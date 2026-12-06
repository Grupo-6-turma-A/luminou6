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

CREATE TABLE endereco (
idEndereco INT PRIMARY KEY,
rua VARCHAR(60),
numero INT,
CEP CHAR(8),
complemento VARCHAR(45),
bairro VARCHAR(45),
fkEmpresa INT NOT NULL UNIQUE,
CONSTRAINT fk_endereco_empresa
FOREIGN KEY (fkEmpresa) REFERENCES empresa(idEmpresa)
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
  metaDLIMaximo DECIMAL(5,2) NOT NULL,
  PRIMARY KEY (fkEstufa, fkFase),
  CONSTRAINT chkFaixaPPFD CHECK (ppfdMinimo < ppfdMaximo),
  CONSTRAINT chkFaixaDLI CHECK (metaDLI < metaDLIMaximo),
  CONSTRAINT fkParametroEstufa FOREIGN KEY (fkEstufa) REFERENCES estufa(idEstufa),
  CONSTRAINT fkParametroFase FOREIGN KEY (fkFase) REFERENCES fase(idFase)
);

-- O sensor já vem cadastrado para a empresa (código impresso no sensor).
-- fkEstufa fica vazio até o administrador colocar o sensor numa estufa pela tela de Configurações.
CREATE TABLE sensor (
  idSensor INT PRIMARY KEY AUTO_INCREMENT,
  codigo VARCHAR(20) NOT NULL UNIQUE,
  nome VARCHAR(45),
  posicao VARCHAR(10),
  status_sensor VARCHAR(45) DEFAULT 'ativo',
  fkEmpresa INT NOT NULL,
  fkEstufa INT NULL,
  CONSTRAINT chkStatusSensor CHECK (status_sensor IN ('ativo', 'inativo')),
  CONSTRAINT chkPosicaoSensor CHECK (posicao IN ('frontal', 'central', 'posterior')),
  CONSTRAINT fkSensorEmpresa FOREIGN KEY (fkEmpresa) REFERENCES empresa(idEmpresa),
  CONSTRAINT fkSensorEstufa FOREIGN KEY (fkEstufa) REFERENCES estufa(idEstufa)
);

CREATE TABLE leitura (
  idLeitura INT PRIMARY KEY AUTO_INCREMENT,
  valorPPFD INT NOT NULL,
  data_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fkSensor INT NOT NULL,
  CONSTRAINT fkLeituraSensor FOREIGN KEY (fkSensor) REFERENCES sensor(idSensor)
);

CREATE TABLE alerta (
  idAlerta INT PRIMARY KEY AUTO_INCREMENT,
  tipo VARCHAR(10) NOT NULL,
  data_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolvido TINYINT NOT NULL DEFAULT 0,
  fkSensor INT NOT NULL,
  CONSTRAINT chkTipoAlerta CHECK (tipo IN ('maximo', 'minimo')),
  CONSTRAINT fkAlertaSensor FOREIGN KEY (fkSensor) REFERENCES sensor(idSensor)
);

INSERT INTO empresa (nome, identificacao_fiscal, email_contato, telefone, codigo_ativacao) VALUES
  ('Baunilhas do Vale', '12345678000190', 'contato@baunilhasdovale.com', '11999990000', 'VALE2026'),
  ('Baunilhas da Serra', '98765432000110', 'contato@baunilhasdaserra.com', '11988880000', 'SERRA2026');

INSERT INTO usuario (nome, email_cadastro, senha_cadastro, fkEmpresa, fkSupervisor, perfil) VALUES
  ('Ana Souza',  'ana@baunilhasdovale.com',   'Admin@2026', 1, NULL, 1),
  ('Bruno Lima', 'bruno@baunilhasdovale.com', 'User@2026',  1, 1,    0);

INSERT INTO usuario (nome, email_cadastro, senha_cadastro, fkEmpresa, fkSupervisor, perfil) VALUES
  ('Paula Morelli', 'paulamorelli@gmail.com', 'paulaadmin2026', 2, NULL, 1);

INSERT INTO fase (nome) VALUES
  ('enraizamento'),
  ('brotamento'),
  ('crescimento'),
  ('floracao');

-- Sensores entregues para cada empresa (ainda sem estufa).
-- Na tela de Configurações o administrador digita o código para colocar o sensor na estufa.
-- O código só é aceito se o sensor for da empresa de quem está logado.
INSERT INTO sensor (codigo, fkEmpresa) VALUES
  ('LUM-1001', 1), ('LUM-1002', 1), ('LUM-1003', 1), ('LUM-1004', 1), ('LUM-1005', 1), ('LUM-1006', 1),
  ('LUM-2001', 2), ('LUM-2002', 2), ('LUM-2003', 2), ('LUM-2004', 2), ('LUM-2005', 2), ('LUM-2006', 2);

-- Estufas, leituras e alertas começam vazios.
-- O primeiro passo é criar as estufas na tela de Configurações (logado como administrador)
-- e colocar os sensores nelas. O dat-acqu-ino lê do banco os sensores ativos que estão em alguma estufa.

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
       COUNT(vs.idSensor)                       AS total_sensores,
       IFNULL(SUM(vs.enviando_dados), 0)        AS sensores_enviando,
       IFNULL(SUM(vs.alertas_max_abertos), 0)   AS alertas_max_abertos,
       IFNULL(SUM(vs.alertas_min_abertos), 0)   AS alertas_min_abertos,
       CASE
         WHEN IFNULL(SUM(vs.alertas_max_abertos), 0) + IFNULL(SUM(vs.alertas_min_abertos), 0) > 0
              THEN 'Atenção'
         WHEN IFNULL(SUM(vs.enviando_dados), 0) < COUNT(vs.idSensor)
              THEN 'Sensor sem dados'
         ELSE 'Adequada'
       END AS situacao
FROM estufa e
LEFT JOIN vw_sensor_status vs ON vs.idEstufa = e.idEstufa
GROUP BY e.idEstufa, e.nome, e.fkEmpresa;

CREATE VIEW vw_kpi_empresa AS
SELECT fkEmpresa,
       COUNT(*)                                                                AS total_estufas,
       SUM(CASE WHEN situacao = 'Atenção' THEN 1 ELSE 0 END)                   AS estufas_em_atencao,
       SUM(CASE WHEN situacao = 'Adequada' THEN 1 ELSE 0 END)                  AS estufas_adequadas,
       SUM(CASE WHEN alertas_max_abertos > 0 THEN 1 ELSE 0 END)                AS estufas_alerta_max,
       SUM(CASE WHEN alertas_min_abertos > 0 THEN 1 ELSE 0 END)                AS estufas_alerta_min,
       SUM(sensores_enviando)                                                  AS sensores_enviando,
       SUM(total_sensores)                                                     AS total_sensores
FROM vw_estufa_resumo
GROUP BY fkEmpresa;

CREATE VIEW vw_alerta_historico AS
SELECT a.idAlerta,
       a.tipo,
       a.data_hora,
       DATE(a.data_hora)       AS dia,
       WEEK(a.data_hora, 1)    AS semana,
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
       SUM(CASE WHEN tipo = 'maximo' THEN 1 ELSE 0 END) AS alertas_max,
       SUM(CASE WHEN tipo = 'minimo' THEN 1 ELSE 0 END) AS alertas_min
FROM vw_alerta_historico
GROUP BY fkEmpresa, idEstufa, estufa, hora;

CREATE VIEW vw_alerta_por_dia AS
SELECT fkEmpresa, idEstufa, estufa, dia, semana,
       SUM(CASE WHEN tipo = 'maximo' THEN 1 ELSE 0 END) AS alertas_max,
       SUM(CASE WHEN tipo = 'minimo' THEN 1 ELSE 0 END) AS alertas_min
FROM vw_alerta_historico
GROUP BY fkEmpresa, idEstufa, estufa, dia, semana;

CREATE VIEW vw_alerta_semana_comparativo AS
SELECT fkEmpresa,
       SUM(CASE WHEN tipo = 'maximo' AND data_hora >= NOW() - INTERVAL 7 DAY THEN 1 ELSE 0 END) AS max_semana_atual,
       SUM(CASE WHEN tipo = 'maximo' AND data_hora < NOW() - INTERVAL 7 DAY AND data_hora >= NOW() - INTERVAL 14 DAY THEN 1 ELSE 0 END) AS max_semana_passada,
       SUM(CASE WHEN tipo = 'minimo' AND data_hora >= NOW() - INTERVAL 7 DAY THEN 1 ELSE 0 END) AS min_semana_atual,
       SUM(CASE WHEN tipo = 'minimo' AND data_hora < NOW() - INTERVAL 7 DAY AND data_hora >= NOW() - INTERVAL 14 DAY THEN 1 ELSE 0 END) AS min_semana_passada
FROM vw_alerta_historico
GROUP BY fkEmpresa;

CREATE VIEW vw_parametro_estufa AS
SELECT e.fkEmpresa,
       e.idEstufa,
       e.nome AS estufa,
       f.idFase,
       f.nome AS fase,
       CASE WHEN e.fkFaseAtual = f.idFase THEN 1 ELSE 0 END AS fase_atual,
       p.ppfdMinimo,
       p.ppfdMaximo,
       p.metaDLI,
       p.metaDLIMaximo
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
