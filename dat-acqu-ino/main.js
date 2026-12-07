const serialport = require('serialport');
const express = require('express');
const mysql = require('mysql2');

const SERIAL_BAUD_RATE = 9600;
const SERVIDOR_PORTA = 3300;

const HABILITAR_OPERACAO_INSERIR = true;

// código do sensor (tabela sensor) que recebe o valor REAL do Arduino.
// Os outros sensores ativos que estão em alguma estufa são "cópias":
// recebem o valor real com uma variação de até VARIACAO_COPIA para mais ou para menos.
// Ex.: Arduino lê 500 -> cada cópia grava algo entre 450 e 550.
const CODIGO_SENSOR_ARDUINO = 'LUM-1001';
const VARIACAO_COPIA = 50;

// "npm run simular" funciona sem o Arduino: um valor falso faz o papel do sensor real
const MODO_SIMULACAO = process.argv.includes('--simular');
const INTERVALO_SIMULACAO_MS = 2000;
// o valor falso começa aqui e sobe ou desce até 30 a cada leitura, sem sair de 100 a 650
const VALOR_INICIAL_SIMULADO = 400;
const PASSO_SIMULADO = 30;

// configurações do banco de dados MySQL
const CONFIG_BANCO = {
    host: '10.18.32.13',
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
        `SELECT s.idSensor, s.codigo, s.nome, p.ppfdMinimo, p.ppfdMaximo
         FROM sensor s
         JOIN estufa e ON e.idEstufa = s.fkEstufa
         LEFT JOIN parametro p ON p.fkEstufa = e.idEstufa AND p.fkFase = e.fkFaseAtual
         WHERE LOWER(s.status_sensor) = 'ativo'
         ORDER BY s.idSensor`
    );
    return sensores;
}

// Grava o valor real no sensor do Arduino e as cópias (real ± 50) nos outros sensores.
// É usada com o Arduino de verdade e também na simulação.
async function gravarLeituras(poolBancoDados, valorReal) {
    let sensores = [];
    try {
        sensores = await buscarSensoresAtivos(poolBancoDados);
    } catch (erro) {
        console.error(`Erro ao buscar os sensores no banco: ${erro.message}`);
        return;
    }

    if (sensores.length === 0) {
        console.log('Nenhum sensor ativo em estufa. Crie as estufas e coloque os sensores na tela Estufas e limites.');
        return;
    }

    for (let i = 0; i < sensores.length; i++) {
        const sensor = sensores[i];
        let valor;
        let origem;

        if (sensor.codigo === CODIGO_SENSOR_ARDUINO) {
            valor = Math.round(valorReal);
            origem = 'real';
        } else {
            // Math.random() * 2 - 1 vai de -1 a +1, então a variação fica entre -50 e +50
            const variacao = Math.round((Math.random() * 2 - 1) * VARIACAO_COPIA);
            valor = Math.max(0, Math.round(valorReal) + variacao);
            origem = `cópia, real ${variacao >= 0 ? '+' : ''}${variacao}`;
        }

        try {
            await registrarLeituraEAlerta(poolBancoDados, sensor.idSensor, valor);
            console.log(`sensor ${sensor.codigo} (${sensor.nome}, ${origem}): ${valor}`);
        } catch (erro) {
            console.error(`Erro ao inserir no banco: ${erro.message}`);
        }
    }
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

        await gravarLeituras(poolBancoDados, valoresReais[0]);
    });

    // evento para lidar com erros na comunicação serial
    arduino.on('error', (mensagem) => {
        console.error(`Erro no arduino (Mensagem: ${mensagem}`)
    });
}

// Simulação sem o sensor físico: a cada 2 segundos cria um valor falso de "Arduino"
// e grava igual ao modo real (sensor do Arduino + cópias)
const simulacao = async (
    valoresSensorLuminosidade
) => {
    const poolBancoDados = mysql.createPool(CONFIG_BANCO).promise();
    let valorFalso = VALOR_INICIAL_SIMULADO;
    console.log('Modo simulação: sem Arduino, gerando valores falsos a cada 2 segundos.');

    const gerar = async () => {
        // sobe ou desce um pouco (entre -30 e +30), sem sair de 100 a 650
        valorFalso = valorFalso + (Math.random() * 2 - 1) * PASSO_SIMULADO;
        if (valorFalso < 100) {
            valorFalso = 100;
        }
        if (valorFalso > 650) {
            valorFalso = 650;
        }

        console.log(`[simulação] "Arduino" leu ${Math.round(valorFalso)}`);
        valoresSensorLuminosidade.push(Math.round(valorFalso));

        if (HABILITAR_OPERACAO_INSERIR) {
            await gravarLeituras(poolBancoDados, valorFalso);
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