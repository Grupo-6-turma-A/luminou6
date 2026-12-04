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
//  - Os demais sensores recebem um valor SIMULADO: valor real × fator ± variação.
// fator 1 = parecido com o real | 1.3 = mais luz | 0.6 = menos luz
// O 2º sensor usa o 2º fator da lista, o 3º usa o 3º, e assim por diante (a lista se repete).
const FATORES_SIMULADOS = [1.0, 0.8, 1.2, 0.6, 1.3, 0.9, 1.1, 0.7];
// quanto o valor simulado oscila, para mais ou para menos
const VARIACAO_SIMULADA = 15;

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

// Busca no banco os sensores ativos (sensores novos entram sem reiniciar o programa)
async function buscarSensoresAtivos(poolBancoDados) {
    const [sensores] = await poolBancoDados.query(
        `SELECT idSensor, nome
         FROM sensor
         WHERE LOWER(status_sensor) = 'ativo'
         ORDER BY idSensor`
    );
    return sensores;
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
                // valor simulado a partir da 1ª leitura real
                const fator = FATORES_SIMULADOS[i % FATORES_SIMULADOS.length];
                const oscilacao = (Math.random() * 2 - 1) * VARIACAO_SIMULADA;
                valor = Math.max(0, Math.round(valoresReais[0] * fator + oscilacao));
                origem = `simulado, fator ${fator}`;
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
    const valorAtual = {};

    const gerar = async () => {
        try {
            // consulta a cada ciclo: sensores novos entram automaticamente
            let [sensores] = await poolBancoDados.query(
                `SELECT s.idSensor, p.ppfdMinimo, p.ppfdMaximo
                 FROM sensor s
                 JOIN estufa e ON e.idEstufa = s.fkEstufa
                 JOIN parametro p ON p.fkEstufa = e.idEstufa AND p.fkFase = e.fkFaseAtual
                 WHERE LOWER(s.status_sensor) = 'ativo'`
            );
            if (idsEscolhidos.length > 0) {
                sensores = sensores.filter((s) => idsEscolhidos.includes(s.idSensor));
            }

            for (const sensor of sensores) {
                const faixa = sensor.ppfdMaximo - sensor.ppfdMinimo;
                const centro = (sensor.ppfdMaximo + sensor.ppfdMinimo) / 2;
                const anterior = valorAtual[sensor.idSensor] ?? centro;
                // variação aleatória que tende a voltar para o centro da faixa
                const novo = anterior + (centro - anterior) * 0.1 + (Math.random() - 0.5) * faixa * 0.6;
                valorAtual[sensor.idSensor] = Math.max(0, Math.round(novo));

                valoresSensorLuminosidade.push(valorAtual[sensor.idSensor]);
                if (HABILITAR_OPERACAO_INSERIR) {
                    await registrarLeituraEAlerta(
                        poolBancoDados,
                        sensor.idSensor,
                        valorAtual[sensor.idSensor]
                    );
                }
                console.log(`[simulação] sensor ${sensor.idSensor}: ${valorAtual[sensor.idSensor]}`);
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