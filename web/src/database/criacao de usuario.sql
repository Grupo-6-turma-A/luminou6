-- SCRIPTS DE CRIAÇÃO E PERMISSIONAMENTO DO USUÁRIO PADRÃO PARA A CONFIGURAÇÃO NO MAIN.JS
-- PRIMEIRO CRIE TODO O BANCO DE DADOS, DEPOIS RODE OS COMANDOS DE CRIAÇÃO DE USUÁRIO

-- Criando usuário padrão de select, insert e update para o sistema
CREATE USER IF NOT EXISTS 'user_api'@'localhost' IDENTIFIED BY 'luminou6@2026';
-- a principio o usuario será apenas local (localhost), mas futuramente sera de acesso remoto ('user_api'@'%')

-- Garantindo as permissões necessárias para o usuário (inclui UPDATE para Configurações e trigger de alertas)
GRANT SELECT, INSERT, UPDATE ON bd_luminousix.* TO 'user_api'@'localhost';
FLUSH PRIVILEGES;