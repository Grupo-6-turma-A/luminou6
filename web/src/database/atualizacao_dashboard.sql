-- Ajustes OPCIONAIS para o dashboard. Rode depois do sqlGrupo.sql.
USE bd_luminousix;

-- 1) Zona do sensor. Sem esta coluna o dashboard funciona por sensor
--    e o filtro de zona fica escondido.
ALTER TABLE sensor ADD COLUMN zona VARCHAR(45);
UPDATE sensor SET zona = 'Frontal' WHERE idSensor IN (1, 3, 4, 5);
UPDATE sensor SET zona = 'Central' WHERE idSensor = 2;

-- 2) Índice para as consultas continuarem rápidas com muitas leituras
CREATE INDEX idx_leitura_sensor_data ON leitura (fkSensor, data_hora);

-- 3) Só se a aplicação web usar o usuário 'user_api':
--    a tela de Configurações precisa de UPDATE na tabela parametro
-- GRANT UPDATE ON bd_luminousix.parametro TO 'user_api'@'localhost';

-- Exemplo: cadastrar mais um sensor (ele aparece sozinho no dashboard)
-- INSERT INTO sensor (nome, status_sensor, fkEstufa) VALUES ('Sensor Luminosidade 06', 'Ativo', 1);
