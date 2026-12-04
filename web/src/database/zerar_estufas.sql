-- Zera os dados das estufas de TODAS as empresas, sem recriar o banco.
-- Apaga: alertas, leituras, sensores, parâmetros e estufas.
-- Mantém: empresas, endereços, usuários (login continua funcionando) e fases.
-- Depois disso, crie as estufas e os sensores na tela de Configurações.

USE bd_luminousix;

-- o MySQL Workbench bloqueia DELETE sem WHERE; isto libera só nesta sessão
SET SQL_SAFE_UPDATES = 0;

-- a ordem importa por causa das chaves estrangeiras
DELETE FROM alerta;
DELETE FROM leitura;
DELETE FROM sensor;
DELETE FROM parametro;
DELETE FROM estufa;

-- os ids voltam a começar do 1
ALTER TABLE alerta AUTO_INCREMENT = 1;
ALTER TABLE leitura AUTO_INCREMENT = 1;
ALTER TABLE sensor AUTO_INCREMENT = 1;
ALTER TABLE estufa AUTO_INCREMENT = 1;
