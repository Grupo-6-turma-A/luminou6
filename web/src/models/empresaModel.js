var database = require("../database/config");

function listar() {
  var instrucaoSql = `SELECT idEmpresa, nome, codigo_ativacao FROM empresa`;

  return database.executar(instrucaoSql);
}

module.exports = { listar };
