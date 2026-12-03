DROP DATABASE IF EXISTS bd_luminousix;
CREATE DATABASE bd_luminousix;
USE bd_luminousix;

CREATE TABLE empresa (
  idEmpresa INT PRIMARY KEY AUTO_INCREMENT,
  nome VARCHAR(100) NOT NULL,
  identificacao_fiscal VARCHAR(45) NOT NULL,
  email_contato VARCHAR(100) NOT NULL,
  telefone VARCHAR(20) NOT NULL,
  codigo_ativacao VARCHAR(45) UNIQUE
);

CREATE TABLE usuario (
  idUsuario INT PRIMARY KEY AUTO_INCREMENT,
  nome VARCHAR(45) NOT NULL,
  email_cadastro VARCHAR(100) NOT NULL UNIQUE,
  senha_cadastro VARCHAR(100) NOT NULL,
  fkEmpresa INT NOT NULL,
  fkSupervisor INT NULL,
  perfil TINYINT NOT NULL DEFAULT 0,
  CONSTRAINT chkPerfil CHECK (perfil IN (0, 1)),
  CONSTRAINT fkUsuarioEmpresa FOREIGN KEY (fkEmpresa) REFERENCES empresa(idEmpresa),
  CONSTRAINT fkUsuarioSupervisor FOREIGN KEY (fkSupervisor) REFERENCES usuario(idUsuario)
);

CREATE TABLE fase (
  idFase INT PRIMARY KEY AUTO_INCREMENT,
  nome VARCHAR(45) NOT NULL UNIQUE
);

CREATE TABLE estufa (
  idEstufa INT PRIMARY KEY AUTO_INCREMENT,
  nome VARCHAR(45) NOT NULL,
  percentual_sombreamento DECIMAL(5,2),
  fkEmpresa INT NOT NULL,
  fkFaseAtual INT NOT NULL,
  CONSTRAINT chkSombreamento CHECK (percentual_sombreamento BETWEEN 0 AND 100),
  CONSTRAINT fkEstufaEmpresa FOREIGN KEY (fkEmpresa) REFERENCES empresa(idEmpresa),
  CONSTRAINT fkEstufaFaseAtual FOREIGN KEY (fkFaseAtual) REFERENCES fase(idFase)
);

CREATE TABLE parametro (
  fkEstufa INT NOT NULL,
  fkFase INT NOT NULL,
  ppfdMinimo INT NOT NULL,
  ppfdMaximo INT NOT NULL,
  metaDLI DECIMAL(5,2) NOT NULL,
  PRIMARY KEY (fkEstufa, fkFase),
  CONSTRAINT chkFaixaPPFD CHECK (ppfdMinimo < ppfdMaximo),
  CONSTRAINT fkParametroEstufa FOREIGN KEY (fkEstufa) REFERENCES estufa(idEstufa),
  CONSTRAINT fkParametroFase FOREIGN KEY (fkFase) REFERENCES fase(idFase)
);

CREATE TABLE sensor (
  idSensor INT PRIMARY KEY AUTO_INCREMENT,
  nome VARCHAR(45) NOT NULL,
  status_sensor VARCHAR(45) DEFAULT 'ativo',
  fkEstufa INT NOT NULL,
  CONSTRAINT chkStatusSensor CHECK (status_sensor IN ('ativo', 'inativo')),
  CONSTRAINT fkSensorEstufa FOREIGN KEY (fkEstufa) REFERENCES estufa(idEstufa)
);

CREATE TABLE leitura (
  idLeitura INT PRIMARY KEY AUTO_INCREMENT,
  valorPPFD INT NOT NULL,
  data_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fkSensor INT NOT NULL,
  CONSTRAINT fkLeituraSensor FOREIGN KEY (fkSensor) REFERENCES sensor(idSensor),
  INDEX idxLeituraSensorData (fkSensor, data_hora)
);

CREATE TABLE alerta (
  idAlerta INT PRIMARY KEY AUTO_INCREMENT,
  tipo VARCHAR(10) NOT NULL,
  data_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolvido TINYINT NOT NULL DEFAULT 0,
  fkSensor INT NOT NULL,
  CONSTRAINT chkTipoAlerta CHECK (tipo IN ('maximo', 'minimo')),
  CONSTRAINT fkAlertaSensor FOREIGN KEY (fkSensor) REFERENCES sensor(idSensor),
  INDEX idxAlertaSensorData (fkSensor, data_hora)
);

INSERT INTO empresa (nome, identificacao_fiscal, email_contato, telefone, codigo_ativacao) VALUES
  ('Baunilhas do Vale', '12345678000190', 'contato@baunilhasdovale.com', '11999990000', 'VALE2026');

INSERT INTO usuario (nome, email_cadastro, senha_cadastro, fkEmpresa, fkSupervisor, perfil) VALUES
  ('Ana Souza',  'ana@baunilhasdovale.com',   'Admin@2026', 1, NULL, 1),
  ('Bruno Lima', 'bruno@baunilhasdovale.com', 'User@2026',  1, 1,    0);

INSERT INTO fase (nome) VALUES
  ('enraizamento'),
  ('brotamento'),
  ('crescimento'),
  ('floracao');

INSERT INTO estufa (nome, percentual_sombreamento, fkEmpresa, fkFaseAtual) VALUES
  ('Estufa 1', 50.00, 1, 3),
  ('Estufa 2', 40.00, 1, 3),
  ('Estufa 3', 55.00, 1, 3);

INSERT INTO parametro (fkEstufa, fkFase, ppfdMinimo, ppfdMaximo, metaDLI) VALUES
  (1, 3, 200, 600, 12.00), (1, 4, 300, 700, 15.00),
  (2, 3, 250, 550, 12.00), (2, 4, 300, 650, 14.00),
  (3, 3, 200, 600, 12.00);

INSERT INTO sensor (nome, status_sensor, fkEstufa) VALUES
  ('Sensor 01', 'ativo', 1), ('Sensor 02', 'ativo', 1),
  ('Sensor 03', 'ativo', 2), ('Sensor 04', 'ativo', 2),
  ('Sensor 05', 'ativo', 3);

INSERT INTO leitura (valorPPFD, data_hora, fkSensor) VALUES
  (410, NOW() - INTERVAL 3 HOUR, 1), (520, NOW() - INTERVAL 2 HOUR, 1), (650, NOW() - INTERVAL 1 MINUTE, 1),
  (390, NOW() - INTERVAL 3 HOUR, 2), (450, NOW() - INTERVAL 2 MINUTE, 2),
  (300, NOW() - INTERVAL 3 HOUR, 3), (180, NOW() - INTERVAL 1 MINUTE, 3),
  (350, NOW() - INTERVAL 2 HOUR, 4),
  (420, NOW() - INTERVAL 1 MINUTE, 5);

INSERT INTO alerta (tipo, data_hora, resolvido, fkSensor) VALUES
  ('maximo', NOW() - INTERVAL 1 MINUTE, 0, 1),
  ('minimo', NOW() - INTERVAL 1 MINUTE, 0, 3),
  ('maximo', NOW() - INTERVAL 1 DAY,    1, 1),
  ('minimo', NOW() - INTERVAL 3 DAY,    1, 5),
  ('maximo', NOW() - INTERVAL 8 DAY,    1, 2);

CREATE VIEW vw_leitura_completa AS
SELECT l.idLeitura,
       l.valorPPFD,
       l.data_hora,
       s.idSensor,
       s.nome  AS sensor,
       e.idEstufa,
       e.nome  AS estufa,
       e.fkEmpresa
FROM leitura l
JOIN sensor s ON s.idSensor = l.fkSensor
JOIN estufa e ON e.idEstufa = s.fkEstufa;

CREATE VIEW vw_sensor_status AS
SELECT s.idSensor,
       s.nome AS sensor,
       s.status_sensor,
       e.idEstufa,
       e.nome AS estufa,
       e.fkEmpresa,
       ult.valorPPFD AS ultimo_ppfd,
       ult.data_hora AS ultima_leitura,
       CASE WHEN ult.data_hora >= NOW() - INTERVAL 5 MINUTE THEN 1 ELSE 0 END AS enviando_dados,
       (SELECT COUNT(*) FROM alerta a
         WHERE a.fkSensor = s.idSensor AND a.resolvido = 0 AND a.tipo = 'maximo') AS alertas_max_abertos,
       (SELECT COUNT(*) FROM alerta a
         WHERE a.fkSensor = s.idSensor AND a.resolvido = 0 AND a.tipo = 'minimo') AS alertas_min_abertos
FROM sensor s
JOIN estufa e ON e.idEstufa = s.fkEstufa
LEFT JOIN leitura ult
       ON ult.idLeitura = (SELECT l2.idLeitura FROM leitura l2
                            WHERE l2.fkSensor = s.idSensor
                            ORDER BY l2.data_hora DESC, l2.idLeitura DESC
                            LIMIT 1);

CREATE VIEW vw_estufa_resumo AS
SELECT e.idEstufa,
       e.nome AS estufa,
       e.fkEmpresa,
       COUNT(vs.idSensor)                     AS total_sensores,
       COALESCE(SUM(vs.enviando_dados), 0)    AS sensores_enviando,
       COALESCE(SUM(vs.alertas_max_abertos), 0) AS alertas_max_abertos,
       COALESCE(SUM(vs.alertas_min_abertos), 0) AS alertas_min_abertos,
       CASE
         WHEN COALESCE(SUM(vs.alertas_max_abertos), 0) + COALESCE(SUM(vs.alertas_min_abertos), 0) > 0
              THEN 'Atenção'
         WHEN COALESCE(SUM(vs.enviando_dados), 0) < COUNT(vs.idSensor)
              THEN 'Sensor sem dados'
         ELSE 'Adequada'
       END AS situacao
FROM estufa e
LEFT JOIN vw_sensor_status vs ON vs.idEstufa = e.idEstufa
GROUP BY e.idEstufa, e.nome, e.fkEmpresa;

CREATE VIEW vw_kpi_empresa AS
SELECT fkEmpresa,
       COUNT(*)                                     AS total_estufas,
       SUM(situacao = 'Atenção')                    AS estufas_em_atencao,
       SUM(situacao = 'Adequada')                   AS estufas_adequadas,
       SUM(alertas_max_abertos > 0)                 AS estufas_alerta_max,
       SUM(alertas_min_abertos > 0)                 AS estufas_alerta_min,
       SUM(sensores_enviando)                       AS sensores_enviando,
       SUM(total_sensores)                          AS total_sensores
FROM vw_estufa_resumo
GROUP BY fkEmpresa;

CREATE VIEW vw_alerta_historico AS
SELECT a.idAlerta,
       a.tipo,
       a.data_hora,
       DATE(a.data_hora)       AS dia,
       YEARWEEK(a.data_hora, 1) AS semana,
       HOUR(a.data_hora)       AS hora,
       a.resolvido,
       s.idSensor,
       s.nome AS sensor,
       e.idEstufa,
       e.nome AS estufa,
       e.fkEmpresa
FROM alerta a
JOIN sensor s ON s.idSensor = a.fkSensor
JOIN estufa e ON e.idEstufa = s.fkEstufa;

CREATE VIEW vw_alerta_por_hora AS
SELECT fkEmpresa, idEstufa, estufa, hora,
       SUM(tipo = 'maximo') AS alertas_max,
       SUM(tipo = 'minimo') AS alertas_min
FROM vw_alerta_historico
GROUP BY fkEmpresa, idEstufa, estufa, hora;

CREATE VIEW vw_alerta_por_dia AS
SELECT fkEmpresa, idEstufa, estufa, dia, semana,
       SUM(tipo = 'maximo') AS alertas_max,
       SUM(tipo = 'minimo') AS alertas_min
FROM vw_alerta_historico
GROUP BY fkEmpresa, idEstufa, estufa, dia, semana;

CREATE VIEW vw_alerta_semana_comparativo AS
SELECT fkEmpresa,
       SUM(tipo = 'maximo' AND semana = YEARWEEK(NOW(), 1))                     AS max_semana_atual,
       SUM(tipo = 'maximo' AND semana = YEARWEEK(NOW() - INTERVAL 7 DAY, 1))    AS max_semana_passada,
       SUM(tipo = 'minimo' AND semana = YEARWEEK(NOW(), 1))                     AS min_semana_atual,
       SUM(tipo = 'minimo' AND semana = YEARWEEK(NOW() - INTERVAL 7 DAY, 1))    AS min_semana_passada
FROM vw_alerta_historico
GROUP BY fkEmpresa;

CREATE VIEW vw_parametro_estufa AS
SELECT e.fkEmpresa,
       e.idEstufa,
       e.nome AS estufa,
       f.idFase,
       f.nome AS fase,
       (e.fkFaseAtual = f.idFase) AS fase_atual,
       p.ppfdMinimo,
       p.ppfdMaximo,
       p.metaDLI
FROM parametro p
JOIN estufa e ON e.idEstufa = p.fkEstufa
JOIN fase   f ON f.idFase   = p.fkFase;

CREATE VIEW vw_usuario AS
SELECT u.idUsuario,
       u.nome,
       u.email_cadastro,
       u.perfil,
       CASE WHEN u.perfil = 1 THEN 'Admin' ELSE 'Funcionário' END AS perfil_nome,
       sup.nome AS supervisor,
       e.idEmpresa AS fkEmpresa,
       e.nome AS empresa
FROM usuario u
JOIN empresa e ON e.idEmpresa = u.fkEmpresa
LEFT JOIN usuario sup ON sup.idUsuario = u.fkSupervisor;

DELIMITER //
CREATE TRIGGER trg_leitura_alerta
AFTER INSERT ON leitura
FOR EACH ROW
BEGIN
  DECLARE v_min INT;
  DECLARE v_max INT;
  DECLARE v_tipo VARCHAR(10);

  SELECT p.ppfdMinimo, p.ppfdMaximo
    INTO v_min, v_max
    FROM sensor s
    JOIN estufa e ON e.idEstufa = s.fkEstufa
    JOIN parametro p ON p.fkEstufa = e.idEstufa AND p.fkFase = e.fkFaseAtual
   WHERE s.idSensor = NEW.fkSensor
   LIMIT 1;

  IF v_min IS NOT NULL AND v_max IS NOT NULL THEN
    IF NEW.valorPPFD > v_max THEN
      SET v_tipo = 'maximo';
    ELSEIF NEW.valorPPFD < v_min THEN
      SET v_tipo = 'minimo';
    ELSE
      SET v_tipo = NULL;
    END IF;

    IF v_tipo IS NULL THEN
      UPDATE alerta
         SET resolvido = 1
       WHERE fkSensor = NEW.fkSensor AND resolvido = 0;
    ELSE
      UPDATE alerta
         SET resolvido = 1
       WHERE fkSensor = NEW.fkSensor AND resolvido = 0 AND tipo <> v_tipo;

      IF NOT EXISTS (
        SELECT 1 FROM alerta
         WHERE fkSensor = NEW.fkSensor AND resolvido = 0 AND tipo = v_tipo
      ) THEN
        INSERT INTO alerta (tipo, data_hora, resolvido, fkSensor)
        VALUES (v_tipo, NEW.data_hora, 0, NEW.fkSensor);
      END IF;
    END IF;
  END IF;
END //
DELIMITER ;
