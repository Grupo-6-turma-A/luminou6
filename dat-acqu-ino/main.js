// importa os bibliotecas necessários
const serialport = require('serialport');
const express = require('express');
const mysql = require('mysql2');

// constantes para configurações
const SERIAL_BAUD_RATE = 9600;
const SERVIDOR_PORTA = 3300;

// habilita ou desabilita a inserção de dados no banco de dados
const HABILITAR_OPERACAO_INSERIR = true;

// Os sensores vêm do BANCO (tabela "sensor", só os com status "ativo"), em ordem de idSensor.
// Crie as estufas e os sensores na tela de Configurações do site.
//  - O 1º sensor ativo recebe o valor REAL do Arduino.
//    (se o Arduino enviar "v1;v2;v3", os 3 primeiros sensores recebem os 3 valores reais)
//  - Os demais sensores recebem um valor SIMULADO com Math.random(), dentro dos
//    parâmetros (PPFD mínimo e máximo) da fase atual da estufa de cada sensor.
// Quanto o valor pode mudar de uma leitura para a outra (0.2 = até 20% da faixa da estufa)
const OSCILACAO_SIMULADA = 0.2;
// Chance de um "pico" que sai da faixa e gera alerta (0.05 = 5% das leituras)
const CHANCE_PICO = 0.05;
// Faixa usada se a estufa ainda não tiver parâmetros cadastrados
const FAIXA_PADRAO = { ppfdMinimo: 200, ppfdMaximo: 600 };

// "npm run simular" gera leituras falsas, sem precisar do Arduino
const MODO_SIMULACAO = process.argv.includes('--simular');
const INTERVALO_SIMULACAO_MS = 2000;

// configurações do banco de dados MySQL
const CONFIG_BANCO = {
    host: '10.18.33.3',
    user: 'aluno',
    password: 'Sptech#2024',
    database: 'bd_luminousix',
    port: 3307
};

// Grava a leitura e atualiza a tabela "alerta" conforme os limites da fase atual da estufa
async function registrarLeituraEAlerta(poolBancoDados, idSensor, valorPPFD) {
    await poolBancoDados.execute(
        'INSERT INTO leitura (valorPPFD, fkSensor) VALUES (?, ?)',
        [valorPPFD, idSensor]
    );

    const [parametros] = await poolBancoDados.query(
        `SELECT p.ppfdMinimo, p.ppfdMaximo
         FROM sensor s
         JOIN estufa e ON e.idEstufa = s.fkEstufa
         JOIN parametro p ON p.fkEstufa = e.idEstufa AND p.fkFase = e.fkFaseAtual
         WHERE s.idSensor = ?
         LIMIT 1`,
        [idSensor]
    );

    if (parametros.length === 0) {
        return;
    }

    const minimo = parametros[0].ppfdMinimo;
    const maximo = parametros[0].ppfdMaximo;
    let tipoAlerta = null;

    if (valorPPFD > maximo) {
        tipoAlerta = 'maximo';
    } else if (valorPPFD < minimo) {
        tipoAlerta = 'minimo';
    }

    if (tipoAlerta === null) {
        await poolBancoDados.execute(
            'UPDATE alerta SET resolvido = 1 WHERE fkSensor = ? AND resolvido = 0',
            [idSensor]
        );
    } else {
        await poolBancoDados.execute(
            'UPDATE alerta SET resolvido = 1 WHERE fkSensor = ? AND resolvido = 0 AND tipo <> ?',
            [idSensor, tipoAlerta]
        );

        const [abertos] = await poolBancoDados.query(
            'SELECT idAlerta FROM alerta WHERE fkSensor = ? AND resolvido = 0 AND tipo = ?',
            [idSensor, tipoAlerta]
        );

        if (abertos.length === 0) {
            await poolBancoDados.execute(
                'INSERT INTO alerta (tipo, resolvido, fkSensor) VALUES (?, 0, ?)',
                [tipoAlerta, idSensor]
            );
        }
    }
}

// Busca no banco os sensores ativos e os limites da fase atual da estufa de cada um
// (sensores novos e limites alterados entram sem reiniciar o programa)
async function buscarSensoresAtivos(poolBancoDados) {
    const [sensores] = await poolBancoDados.query(
        `SELECT s.idSensor, s.nome, p.ppfdMinimo, p.ppfdMaximo
         FROM sensor s
         JOIN estufa e ON e.idEstufa = s.fkEstufa
         LEFT JOIN parametro p ON p.fkEstufa = e.idEstufa AND p.fkFase = e.fkFaseAtual
         WHERE LOWER(s.status_sensor) = 'ativo'
         ORDER BY s.idSensor`
    );
    return sensores;
}

// último valor simulado de cada sensor (para a leitura seguinte partir dele)
const ultimoValorSimulado = {};

// Gera o próximo valor de um sensor com Math.random(), a partir dos parâmetros da estufa.
// O valor anda aos poucos (não pula de um extremo ao outro), tende a voltar para o meio
// da faixa e, de vez em quando, dá um pico para fora da faixa.
function gerarValorSimulado(sensor) {
    let minimo = Number(sensor.ppfdMinimo);
    let maximo = Number(sensor.ppfdMaximo);
    if (sensor.ppfdMinimo == null || sensor.ppfdMaximo == null) {
        minimo = FAIXA_PADRAO.ppfdMinimo;
        maximo = FAIXA_PADRAO.ppfdMaximo;
    }

    const faixa = maximo - minimo;
    const centro = (minimo + maximo) / 2;

    // primeira leitura: um valor qualquer dentro da faixa
    let anterior = ultimoValorSimulado[sensor.idSensor];
    if (anterior === undefined) {
        anterior = minimo + Math.random() * faixa;
    }

    // Math.random() - 0.5 vai de -0.5 a +0.5: sobe ou desce um pouco
    const passo = (Math.random() - 0.5) * faixa * OSCILACAO_SIMULADA;
    // puxa 15% de volta para o centro, para não fugir da faixa para sempre
    const voltaAoCentro = (centro - anterior) * 0.15;
    let novo = anterior + passo + voltaAoCentro;

    // pico: passa do máximo ou fica abaixo do mínimo
    if (Math.random() < CHANCE_PICO) {
        if (Math.random() < 0.5) {
            novo = maximo + Math.random() * faixa * 0.3;
        } else {
            novo = minimo - Math.random() * faixa * 0.3;
        }
    }

    novo = Math.max(0, Math.round(novo));
    ultimoValorSimulado[sensor.idSensor] = novo;
    return novo;
}

// função para comunicação serial
const serial = async (
    valoresSensorLuminosidade
) => {

    // conexão com o banco de dados MySQL
    let poolBancoDados = mysql.createPool(CONFIG_BANCO).promise();
// lista as portas seriais disponíveis e procura pelo Arduino
    const portas = await serialport.SerialPort.list();
    const portaArduino = portas.find((porta) => porta.vendorId == 2341 && porta.productId == 43);
    if (!portaArduino) {
        throw new Error('O arduino não foi encontrado em nenhuma porta serial');
    }

    // configura a porta serial com o baud rate especificado
    const arduino = new serialport.SerialPort(
        {
            path: portaArduino.path,
            baudRate: SERIAL_BAUD_RATE
        }
    );

    // evento quando a porta serial é aberta
    arduino.on('open', () => {
        console.log(`A leitura do arduino foi iniciada na porta ${portaArduino.path} utilizando Baud Rate de ${SERIAL_BAUD_RATE}`);
    });

    // processa os dados recebidos do Arduino
    arduino.pipe(new serialport.ReadlineParser({ delimiter: '\r\n' })).on('data', async (data) => {
        console.log(data);
        const partes = data.split(';');

        // guarda só os números (ignora linhas incompletas ou com texto)
        const valoresReais = [];
        for (let i = 0; i < partes.length; i++) {
            const numero = parseFloat(partes[i]);
            if (!Number.isNaN(numero)) {
                valoresReais.push(numero);
            }
        }
        if (valoresReais.length === 0) {
            return;
        }

        valoresSensorLuminosidade.push(valoresReais[0]);

        if (!HABILITAR_OPERACAO_INSERIR) {
            return;
        }

        let sensores = [];
        try {
            sensores = await buscarSensoresAtivos(poolBancoDados);
        } catch (erro) {
            console.error(`Erro ao buscar os sensores no banco: ${erro.message}`);
            return;
        }

        if (sensores.length === 0) {
            console.log('Nenhum sensor ativo no banco. Crie as estufas e os sensores na tela de Configurações.');
            return;
        }

        for (let i = 0; i < sensores.length; i++) {
            const sensor = sensores[i];
            let valor;
            let origem;

            if (i < valoresReais.length) {
                // valor real vindo do Arduino
                valor = Math.round(valoresReais[i]);
                origem = 'real';
            } else {
                // valor simulado com Math.random() dentro dos parâmetros da estufa
                valor = gerarValorSimulado(sensor);
                origem = `simulado, faixa ${sensor.ppfdMinimo ?? '?'}-${sensor.ppfdMaximo ?? '?'}`;
            }

            try {
                await registrarLeituraEAlerta(poolBancoDados, sensor.idSensor, valor);
                console.log(`sensor ${sensor.idSensor} (${sensor.nome}, ${origem}): ${valor}`);
            } catch (erro) {
                console.error(`Erro ao inserir no banco: ${erro.message}`);
            }
        }
    });

    // evento para lidar com erros na comunicação serial
    arduino.on('error', (mensagem) => {
        console.error(`Erro no arduino (Mensagem: ${mensagem}`)
    });
}

// gera leituras para os sensores "Ativo" do banco, em torno dos limites de cada estufa.
// Opcional: informar os ids -> npm run simular -- 1 2
const simulacao = async (
    valoresSensorLuminosidade
) => {
    const poolBancoDados = mysql.createPool(CONFIG_BANCO).promise();
    const idsEscolhidos = process.argv.map(Number).filter((n) => Number.isInteger(n) && n > 0);

    const gerar = async () => {
        try {
            // consulta a cada ciclo: sensores novos entram automaticamente
            let sensores = await buscarSensoresAtivos(poolBancoDados);
            if (idsEscolhidos.length > 0) {
                sensores = sensores.filter((s) => idsEscolhidos.includes(s.idSensor));
            }
            if (sensores.length === 0) {
                console.log('[simulação] Nenhum sensor ativo no banco. Crie as estufas e os sensores na tela de Configurações.');
            }

            for (const sensor of sensores) {
                const valor = gerarValorSimulado(sensor);

                valoresSensorLuminosidade.push(valor);
                if (HABILITAR_OPERACAO_INSERIR) {
                    await registrarLeituraEAlerta(poolBancoDados, sensor.idSensor, valor);
                }
                console.log(`[simulação] sensor ${sensor.idSensor} (${sensor.nome}): ${valor}`);
            }
        } catch (erro) {
            console.error(`Erro na simulação: ${erro.message}`);
        }
        setTimeout(gerar, INTERVALO_SIMULACAO_MS);
    };

    gerar();
}

// função para criar e configurar o servidor web
const servidor = (
    valoresSensorLuminosidade
) => {
    const app = express();

    // configurações de requisição e resposta
    app.use((request, response, next) => {
        response.header('Access-Control-Allow-Origin', '*');
        response.header('Access-Control-Allow-Headers', 'Origin, Content-Type, Accept');
        next();
    });

    // inicia o servidor na porta especificada
    app.listen(SERVIDOR_PORTA, () => {
        console.log(`API executada com sucesso na porta ${SERVIDOR_PORTA}`);
    });

    // define os endpoints da API para cada tipo de sensor
    app.get('/sensores/luminosidade', (_, response) => {
        return response.json(valoresSensorLuminosidade);
    });
}

// função principal assíncrona para iniciar a comunicação serial e o servidor web
(async () => {
    // arrays para armazenar os valores dos sensores
    const valoresSensorLuminosidade = [];

    // inicia a comunicação serial (ou a simulação)
    const leitura = MODO_SIMULACAO ? simulacao : serial;
    await leitura(
        valoresSensorLuminosidade
    );

    // inicia o servidor web
    servidor(
        valoresSensorLuminosidade
    );
})();