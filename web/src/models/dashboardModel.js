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

function buscarEstufas(idEmpresa) {
    var filtro = filtrarPorEmpresa(idEmpresa);
    var instrucaoSql = `
        SELECT e.idEstufa, e.fkEmpresa, e.nome, e.percentual_sombreamento, p.idParametro,
               p.ppfdMinimo, p.ppfdMaximo, p.metaDLI, p.faseDesenvolvimento
        FROM estufa e
        JOIN parametro p ON p.idParametro = e.fkParametro
        ${filtro.condicao}
        ORDER BY e.nome`;
    return database.executar(instrucaoSql, filtro.valores);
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

function buscarEmailUsuario(idUsuario) {
    return database.executar("SELECT email_cadastro FROM usuario WHERE idUsuario = ?", [idUsuario]);
}

function atualizarParametro(idParametro, ppfdMinimo, ppfdMaximo, metaDLI, fase) {
    var instrucaoSql = `
        UPDATE parametro
        SET ppfdMinimo = ?, ppfdMaximo = ?, metaDLI = ?, faseDesenvolvimento = ?
        WHERE idParametro = ?`;
    return database.executar(instrucaoSql, [ppfdMinimo, ppfdMaximo, metaDLI, fase, idParametro]);
}

module.exports = {
    buscarAgora,
    buscarEstufas,
    buscarSensores,
    buscarUltimasLeituras,
    buscarSeriePorMinuto,
    buscarLeituras,
    buscarEmailUsuario,
    atualizarParametro
};
