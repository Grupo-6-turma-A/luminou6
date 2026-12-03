-- Ajustes OPCIONAIS para o dashboard. Rode depois do SCRIPT_LUMINOUSIX.sql.
USE bd_luminousix;

-- 1) Zona do sensor. Sem esta coluna o dashboard funciona por sensor
--    e o filtro de zona fica escondido.
ALTER TABLE sensor ADD COLUMN zona VARCHAR(45);
UPDATE sensor SET zona = 'Frontal' WHERE idSensor IN (1, 3, 4, 5);
UPDATE sensor SET zona = 'Central' WHERE idSensor = 2;

-- 2) Só se a aplicação web usar o usuário 'user_api':
--    a tela de Configurações e a trigger de alertas precisam de UPDATE no banco
-- GRANT UPDATE ON bd_luminousix.* TO 'user_api'@'localhost';

-- Exemplo: cadastrar mais um sensor (ele aparece sozinho no dashboard)
-- INSERT INTO sensor (nome, status_sensor, fkEstufa) VALUES ('Sensor 06', 'ativo', 1);
