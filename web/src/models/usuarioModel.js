var database = require("../database/config");

function autenticar(email, senha) {
    console.log("ACESSEI O USUARIO MODEL - function autenticar():", email);
    var instrucaoSql = `
        SELECT idUsuario, nome, email_cadastro, fkEmpresa AS empresaId, perfil
        FROM usuario
        WHERE email_cadastro = ? AND senha_cadastro = ?;
    `;
    return database.executar(instrucaoSql, [email, senha]);
}

function cadastrar(nome, email, senha, fkEmpresa) {
    console.log("ACESSEI O USUARIO MODEL - function cadastrar():", nome, email, fkEmpresa);
    var instrucaoSql = `
        INSERT INTO usuario (nome, email_cadastro, senha_cadastro, fkEmpresa)
        VALUES (?, ?, ?, ?);
    `;
    return database.executar(instrucaoSql, [nome, email, senha, fkEmpresa]);
}

module.exports = {
    autenticar,
    cadastrar
};