var database = require("../database/config");

function buscarAgora() {
    return database.executar("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS agora");
}

function buscarFases() {
    return database.executar("SELECT idFase, nome FROM fase ORDER BY idFase");
}

// só as estufas da empresa de quem está logado
function buscarEstufas(idEmpresa) {
    var instrucaoSql = `
        SELECT e.idEstufa, e.fkEmpresa, e.nome, e.percentual_sombreamento,
               e.fkFaseAtual AS idFase, f.nome AS faseDesenvolvimento,
               p.ppfdMinimo, p.ppfdMaximo, p.metaDLI, p.metaDLIMaximo
        FROM estufa e
        JOIN fase f ON f.idFase = e.fkFaseAtual
        JOIN parametro p ON p.fkEstufa = e.idEstufa AND p.fkFase = e.fkFaseAtual
        WHERE e.fkEmpresa = ?
        ORDER BY e.nome`;
    return database.executar(instrucaoSql, [idEmpresa]);
}

function buscarParametrosEstufas(idsEstufas) {
    var instrucaoSql = `
        SELECT p.fkEstufa, p.fkFase, f.nome AS fase,
               p.ppfdMinimo, p.ppfdMaximo, p.metaDLI, p.metaDLIMaximo
        FROM parametro p
        JOIN fase f ON f.idFase = p.fkFase
        WHERE p.fkEstufa IN (?)
        ORDER BY p.fkEstufa, p.fkFase`;
    return database.executar(instrucaoSql, [idsEstufas]);
}

// sensores da empresa que já estão em alguma estufa
function buscarSensores(idEmpresa) {
    var instrucaoSql = `
        SELECT s.idSensor, s.codigo, s.nome, s.posicao, s.status_sensor, s.fkEstufa
        FROM sensor s
        JOIN estufa e ON e.idEstufa = s.fkEstufa
        WHERE e.fkEmpresa = ?
        ORDER BY s.idSensor`;
    return database.executar(instrucaoSql, [idEmpresa]);
}

// última leitura de cada sensor até a data/hora informada
function buscarUltimasLeituras(idsSensores, ate) {
    var instrucaoSql = `
        SELECT l.fkSensor, l.valorPPFD, DATE_FORMAT(l.data_hora, '%Y-%m-%d %H:%i:%s') AS dataHora
        FROM leitura l
        JOIN (
            SELECT fkSensor, MAX(data_hora) AS ultima
            FROM leitura
            WHERE fkSensor IN (?) AND data_hora <= ?
            GROUP BY fkSensor
        ) u ON u.fkSensor = l.fkSensor AND u.ultima = l.data_hora
        ORDER BY l.idLeitura`;
    return database.executar(instrucaoSql, [idsSensores, ate]);
}

// médias por minuto (evita trazer milhares de linhas do Arduino para o servidor)
function buscarSeriePorMinuto(idsSensores, inicio, fim) {
    var instrucaoSql = `
        SELECT fkSensor, DATE_FORMAT(data_hora, '%Y-%m-%d %H:%i') AS minuto,
               AVG(valorPPFD) AS media, COUNT(*) AS quantidade
        FROM leitura
        WHERE fkSensor IN (?) AND data_hora >= ? AND data_hora <= ?
        GROUP BY fkSensor, minuto
        ORDER BY minuto`;
    return database.executar(instrucaoSql, [idsSensores, inicio, fim]);
}

function buscarLeituras(idsSensores, inicio, fim) {
    var instrucaoSql = `
        SELECT fkSensor, valorPPFD, DATE_FORMAT(data_hora, '%Y-%m-%d %H:%i:%s') AS dataHora
        FROM leitura
        WHERE fkSensor IN (?) AND data_hora >= ? AND data_hora <= ?
        ORDER BY data_hora`;
    return database.executar(instrucaoSql, [idsSensores, inicio, fim]);
}

function buscarPerfilUsuario(idUsuario) {
    var instrucaoSql = "SELECT idUsuario, perfil, fkEmpresa FROM usuario WHERE idUsuario = ?";
    return database.executar(instrucaoSql, [idUsuario]);
}

function buscarParametro(idEstufa, idFase) {
    var instrucaoSql = `
        SELECT fkEstufa, fkFase
        FROM parametro
        WHERE fkEstufa = ? AND fkFase = ?`;
    return database.executar(instrucaoSql, [idEstufa, idFase]);
}

function inserirParametro(idEstufa, idFase, ppfdMinimo, ppfdMaximo, metaDLI, metaDLIMaximo) {
    var instrucaoSql = `
        INSERT INTO parametro (fkEstufa, fkFase, ppfdMinimo, ppfdMaximo, metaDLI, metaDLIMaximo)
        VALUES (?, ?, ?, ?, ?, ?)`;
    return database.executar(instrucaoSql, [idEstufa, idFase, ppfdMinimo, ppfdMaximo, metaDLI, metaDLIMaximo]);
}

function atualizarParametro(idEstufa, idFase, ppfdMinimo, ppfdMaximo, metaDLI, metaDLIMaximo) {
    var instrucaoSql = `
        UPDATE parametro
        SET ppfdMinimo = ?, ppfdMaximo = ?, metaDLI = ?, metaDLIMaximo = ?
        WHERE fkEstufa = ? AND fkFase = ?`;
    return database.executar(instrucaoSql, [ppfdMinimo, ppfdMaximo, metaDLI, metaDLIMaximo, idEstufa, idFase]);
}

function atualizarFaseEstufa(idEstufa, idFase) {
    var instrucaoSql = `
        UPDATE estufa
        SET fkFaseAtual = ?
        WHERE idEstufa = ?`;
    return database.executar(instrucaoSql, [idFase, idEstufa]);
}

function inserirEstufa(nome, sombreamento, idEmpresa, idFase) {
    var instrucaoSql = `
        INSERT INTO estufa (nome, percentual_sombreamento, fkEmpresa, fkFaseAtual)
        VALUES (?, ?, ?, ?)`;
    return database.executar(instrucaoSql, [nome, sombreamento, idEmpresa, idFase]);
}

// procura o sensor pelo código impresso nele
function buscarSensorPorCodigo(codigo) {
    var instrucaoSql = `
        SELECT s.idSensor, s.codigo, s.fkEmpresa, s.fkEstufa, e.nome AS nomeEstufa
        FROM sensor s
        LEFT JOIN estufa e ON e.idEstufa = s.fkEstufa
        WHERE s.codigo = ?`;
    return database.executar(instrucaoSql, [codigo]);
}

// coloca o sensor na estufa com o nome e a posição escolhidos
function colocarSensorNaEstufa(idSensor, idEstufa, nome, posicao) {
    var instrucaoSql = `
        UPDATE sensor
        SET fkEstufa = ?, nome = ?, posicao = ?, status_sensor = 'ativo'
        WHERE idSensor = ?`;
    return database.executar(instrucaoSql, [idEstufa, nome, posicao, idSensor]);
}

/* ---------- remover estufa (a ordem importa por causa das chaves estrangeiras) ---------- */

function apagarAlertasDaEstufa(idEstufa) {
    var instrucaoSql = `
        DELETE FROM alerta
        WHERE fkSensor IN (SELECT idSensor FROM sensor WHERE fkEstufa = ?)`;
    return database.executar(instrucaoSql, [idEstufa]);
}

function apagarLeiturasDaEstufa(idEstufa) {
    var instrucaoSql = `
        DELETE FROM leitura
        WHERE fkSensor IN (SELECT idSensor FROM sensor WHERE fkEstufa = ?)`;
    return database.executar(instrucaoSql, [idEstufa]);
}

// o sensor não é apagado: sai da estufa e fica livre para ser usado em outra
function tirarSensoresDaEstufa(idEstufa) {
    var instrucaoSql = `
        UPDATE sensor
        SET fkEstufa = NULL, nome = NULL, posicao = NULL, status_sensor = 'ativo'
        WHERE fkEstufa = ?`;
    return database.executar(instrucaoSql, [idEstufa]);
}

function apagarParametrosDaEstufa(idEstufa) {
    var instrucaoSql = "DELETE FROM parametro WHERE fkEstufa = ?";
    return database.executar(instrucaoSql, [idEstufa]);
}

function apagarEstufa(idEstufa) {
    var instrucaoSql = "DELETE FROM estufa WHERE idEstufa = ?";
    return database.executar(instrucaoSql, [idEstufa]);
}

function atualizarStatusSensor(idSensor, status) {
    var instrucaoSql = `
        UPDATE sensor
        SET status_sensor = ?
        WHERE idSensor = ?`;
    return database.executar(instrucaoSql, [status, idSensor]);
}

module.exports = {
    inserirEstufa,
    buscarSensorPorCodigo,
    colocarSensorNaEstufa,
    apagarAlertasDaEstufa,
    apagarLeiturasDaEstufa,
    tirarSensoresDaEstufa,
    apagarParametrosDaEstufa,
    apagarEstufa,
    atualizarStatusSensor,
    buscarAgora,
    buscarFases,
    buscarEstufas,
    buscarParametrosEstufas,
    buscarParametro,
    inserirParametro,
    atualizarParametro,
    atualizarFaseEstufa,
    buscarSensores,
    buscarUltimasLeituras,
    buscarSeriePorMinuto,
    buscarLeituras,
    buscarPerfilUsuario
};
