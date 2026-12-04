var database = require("../database/config");
var regras = require("../services/regras");

function filtrarPorEmpresa(idEmpresa) {
    if (regras.TODOS_VEEM_TODAS_AS_ESTUFAS) {
        return { condicao: "", valores: [] };
    }
    return { condicao: "WHERE e.fkEmpresa = ?", valores: [idEmpresa] };
}

function buscarAgora() {
    return database.executar("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS agora");
}

function buscarFases() {
    return database.executar("SELECT idFase, nome FROM fase ORDER BY idFase");
}

function buscarEstufas(idEmpresa) {
    var filtro = filtrarPorEmpresa(idEmpresa);
    var instrucaoSql = `
        SELECT e.idEstufa, e.fkEmpresa, e.nome, e.percentual_sombreamento,
               e.fkFaseAtual AS idFase, f.nome AS faseDesenvolvimento,
               p.ppfdMinimo, p.ppfdMaximo, p.metaDLI
        FROM estufa e
        JOIN fase f ON f.idFase = e.fkFaseAtual
        JOIN parametro p ON p.fkEstufa = e.idEstufa AND p.fkFase = e.fkFaseAtual
        ${filtro.condicao}
        ORDER BY e.nome`;
    return database.executar(instrucaoSql, filtro.valores);
}

function buscarParametrosEstufas(idsEstufas) {
    var instrucaoSql = `
        SELECT p.fkEstufa, p.fkFase, f.nome AS fase,
               p.ppfdMinimo, p.ppfdMaximo, p.metaDLI
        FROM parametro p
        JOIN fase f ON f.idFase = p.fkFase
        WHERE p.fkEstufa IN (?)
        ORDER BY p.fkEstufa, p.fkFase`;
    return database.executar(instrucaoSql, [idsEstufas]);
}

// s.* para trazer também a coluna "zona", caso ela exista no banco
function buscarSensores(idEmpresa) {
    var filtro = filtrarPorEmpresa(idEmpresa);
    var instrucaoSql = `
        SELECT s.*
        FROM sensor s
        JOIN estufa e ON e.idEstufa = s.fkEstufa
        ${filtro.condicao}
        ORDER BY s.idSensor`;
    return database.executar(instrucaoSql, filtro.valores);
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
    var instrucaoSql = "SELECT idUsuario, perfil FROM usuario WHERE idUsuario = ?";
    return database.executar(instrucaoSql, [idUsuario]);
}

function buscarParametro(idEstufa, idFase) {
    var instrucaoSql = `
        SELECT fkEstufa, fkFase
        FROM parametro
        WHERE fkEstufa = ? AND fkFase = ?`;
    return database.executar(instrucaoSql, [idEstufa, idFase]);
}

function inserirParametro(idEstufa, idFase, ppfdMinimo, ppfdMaximo, metaDLI) {
    var instrucaoSql = `
        INSERT INTO parametro (fkEstufa, fkFase, ppfdMinimo, ppfdMaximo, metaDLI)
        VALUES (?, ?, ?, ?, ?)`;
    return database.executar(instrucaoSql, [idEstufa, idFase, ppfdMinimo, ppfdMaximo, metaDLI]);
}

function atualizarParametro(idEstufa, idFase, ppfdMinimo, ppfdMaximo, metaDLI) {
    var instrucaoSql = `
        UPDATE parametro
        SET ppfdMinimo = ?, ppfdMaximo = ?, metaDLI = ?
        WHERE fkEstufa = ? AND fkFase = ?`;
    return database.executar(instrucaoSql, [ppfdMinimo, ppfdMaximo, metaDLI, idEstufa, idFase]);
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

function inserirSensor(nome, idEstufa) {
    var instrucaoSql = `
        INSERT INTO sensor (nome, status_sensor, fkEstufa)
        VALUES (?, 'ativo', ?)`;
    return database.executar(instrucaoSql, [nome, idEstufa]);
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
    inserirSensor,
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
