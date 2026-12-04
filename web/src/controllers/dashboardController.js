var dashboardModel = require("../models/dashboardModel");
var calculo = require("../services/monitoramento");
var regras = require("../services/regras");

/* ---------- funções de apoio ---------- */

function idValido(valor) {
    var numero = Number(valor);
    return valor != undefined && String(valor).trim() != "" && Number.isInteger(numero) && numero > 0;
}

function dataValida(texto) {
    if (!texto || texto.length != 10) {
        return false;
    }
    var partes = texto.split("-");
    if (partes.length != 3) {
        return false;
    }
    var ano = Number(partes[0]);
    var mes = Number(partes[1]);
    var dia = Number(partes[2]);
    if (isNaN(ano) || isNaN(mes) || isNaN(dia)) {
        return false;
    }
    return calculo.paraTexto(calculo.paraSegundos(texto)).startsWith(texto);
}

async function carregarEmpresa(idEmpresa) {
    var resultadoAgora = await dashboardModel.buscarAgora();
    var agora = resultadoAgora[0].agora;
    var estufasBanco = await dashboardModel.buscarEstufas(Number(idEmpresa));
    var sensoresBanco = await dashboardModel.buscarSensores(Number(idEmpresa));

    var estufas = [];
    for (var i = 0; i < estufasBanco.length; i++) {
        var e = estufasBanco[i];
        estufas.push({
            id: e.idEstufa,
            idEmpresa: e.fkEmpresa,
            nome: e.nome,
            sombreamento: e.percentual_sombreamento,
            idFase: e.idFase,
            parametro: {
                ppfdMinimo: Number(e.ppfdMinimo),
                ppfdMaximo: Number(e.ppfdMaximo),
                metaDLI: Number(e.metaDLI),
                fase: e.faseDesenvolvimento
            }
        });
    }

    var sensores = [];
    for (var j = 0; j < sensoresBanco.length; j++) {
        var s = sensoresBanco[j];
        var statusTexto = s.status_sensor ? String(s.status_sensor).toLowerCase() : "";
        sensores.push({
            id: s.idSensor,
            nome: s.nome,
            zona: s.zona || null,
            ativo: statusTexto == "ativo",
            idEstufa: s.fkEstufa
        });
    }

    return {
        agora: agora,
        hoje: agora.slice(0, 10),
        estufas: estufas,
        sensores: sensores
    };
}

function buscarEstufaDaEmpresa(empresa, idEstufa) {
    for (var i = 0; i < empresa.estufas.length; i++) {
        if (empresa.estufas[i].id == idEstufa) {
            return empresa.estufas[i];
        }
    }
    return null;
}

function buscarSensoresDaEstufa(empresa, idEstufa) {
    var lista = [];
    for (var i = 0; i < empresa.sensores.length; i++) {
        if (empresa.sensores[i].idEstufa == idEstufa) {
            lista.push(empresa.sensores[i]);
        }
    }
    return lista;
}

async function ultimasPorSensor(ids, ate) {
    var mapa = {};
    if (ids.length > 0) {
        var linhas = await dashboardModel.buscarUltimasLeituras(ids, ate);
        for (var i = 0; i < linhas.length; i++) {
            var l = linhas[i];
            mapa[l.fkSensor] = {
                valor: Number(l.valorPPFD),
                dataHora: l.dataHora
            };
        }
    }
    return mapa;
}

async function seriesPorSensor(ids, dataInicio, dataFim) {
    var mapa = {};
    if (ids.length > 0) {
        var linhas = await dashboardModel.buscarSeriePorMinuto(ids, dataInicio + " 00:00:00", dataFim + " 23:59:59");
        for (var i = 0; i < linhas.length; i++) {
            var l = linhas[i];
            if (!mapa[l.fkSensor]) {
                mapa[l.fkSensor] = [];
            }
            mapa[l.fkSensor].push({
                minuto: l.minuto,
                media: Number(l.media),
                quantidade: Number(l.quantidade)
            });
        }
    }
    return mapa;
}

function maisRecente(ultimas, ids) {
    var maior = null;
    for (var i = 0; i < ids.length; i++) {
        var leitura = ultimas[ids[i]];
        if (leitura && (maior == null || leitura.dataHora > maior)) {
            maior = leitura.dataHora;
        }
    }
    return maior;
}

// alertas de um período, para o histórico e a visão geral
function montarAlertas(empresa, series, ultimas, inicio, fim) {
    var alertas = [];

    for (var i = 0; i < empresa.sensores.length; i++) {
        var sensor = empresa.sensores[i];
        var estufa = buscarEstufaDaEmpresa(empresa, sensor.idEstufa);
        if (!estufa) {
            continue;
        }
        var ultima = ultimas[sensor.id];
        var serieSensor = series[sensor.id] || [];
        var episodios = calculo.montarEpisodios(serieSensor, estufa.parametro, empresa.agora);

        for (var j = 0; j < episodios.length; j++) {
            var ep = episodios[j];
            if (ep.data >= inicio && ep.data <= fim) {
                var status = ep.status;
                if (!sensor.ativo && status == "Ativo") {
                    status = "Encerrado";
                }
                alertas.push({
                    idEstufa: estufa.id,
                    estufa: estufa.nome,
                    idSensor: sensor.id,
                    sensor: sensor.nome,
                    zona: sensor.zona,
                    tipo: ep.tipo,
                    data: ep.data,
                    inicio: ep.inicio,
                    inicioMinuto: ep.inicioMinuto,
                    duracao: ep.duracao,
                    valor: ep.valor,
                    status: status
                });
            }
        }

        // sensor ativo que parou de enviar leituras
        if (sensor.ativo && ultima && calculo.semDados(ultima, empresa.agora)) {
            var dataParada = ultima.dataHora.slice(0, 10);
            if (dataParada <= fim && (dataParada >= inicio || fim >= empresa.hoje)) {
                var minutosParado = Math.round(
                    (calculo.paraSegundos(empresa.agora) - calculo.paraSegundos(ultima.dataHora)) / 60
                );
                alertas.push({
                    idEstufa: estufa.id,
                    estufa: estufa.nome,
                    idSensor: sensor.id,
                    sensor: sensor.nome,
                    zona: sensor.zona,
                    tipo: "semdados",
                    data: dataParada,
                    inicio: ultima.dataHora.slice(11, 16),
                    duracao: minutosParado,
                    valor: null,
                    status: "Ativo"
                });
            }
        }
    }

    alertas.sort(function (a, b) {
        return (b.data + b.inicio).localeCompare(a.data + a.inicio);
    });

    return alertas;
}

/* ---------- rotas ---------- */

async function listarEstufas(req, res) {
    try {
        if (!idValido(req.params.idEmpresa)) {
            return res.status(400).json({ mensagem: "Empresa inválida." });
        }

        var empresa = await carregarEmpresa(req.params.idEmpresa);
        var fasesBanco = await dashboardModel.buscarFases();

        var idsEstufas = [];
        for (var i = 0; i < empresa.estufas.length; i++) {
            idsEstufas.push(empresa.estufas[i].id);
        }

        var parametrosSalvos = [];
        if (idsEstufas.length > 0) {
            parametrosSalvos = await dashboardModel.buscarParametrosEstufas(idsEstufas);
        }

        var parametrosPorEstufa = {};
        for (var p = 0; p < parametrosSalvos.length; p++) {
            var item = parametrosSalvos[p];
            if (!parametrosPorEstufa[item.fkEstufa]) {
                parametrosPorEstufa[item.fkEstufa] = {};
            }
            parametrosPorEstufa[item.fkEstufa][item.fase] = {
                ppfdMinimo: Number(item.ppfdMinimo),
                ppfdMaximo: Number(item.ppfdMaximo),
                metaDLI: Number(item.metaDLI),
                fase: item.fase
            };
        }

        var nomesFases = [];
        for (var f = 0; f < fasesBanco.length; f++) {
            nomesFases.push(fasesBanco[f].nome);
        }

        var resposta = [];
        for (var k = 0; k < empresa.estufas.length; k++) {
            var estufa = empresa.estufas[k];
            resposta.push({
                id: estufa.id,
                nome: estufa.nome,
                parametro: estufa.parametro,
                parametrosPorFase: parametrosPorEstufa[estufa.id] || {},
                fases: nomesFases,
                sensores: buscarSensoresDaEstufa(empresa, estufa.id)
            });
        }

        res.status(200).json(resposta);
    } catch (erro) {
        console.log("Erro ao listar estufas:", erro.sqlMessage || erro);
        res.status(500).json({ mensagem: "Erro ao consultar o banco de dados." });
    }
}

// página "Estufas e sensores"
async function detalharEstufa(req, res) {
    try {
        if (!idValido(req.params.idEmpresa)) {
            return res.status(400).json({ mensagem: "Empresa inválida." });
        }

        var empresa = await carregarEmpresa(req.params.idEmpresa);
        var estufa = buscarEstufaDaEmpresa(empresa, req.params.idEstufa);
        if (!estufa) {
            return res.status(404).json({ mensagem: "Estufa não encontrada para esta empresa." });
        }

        var sensores = buscarSensoresDaEstufa(empresa, estufa.id);
        var ids = [];
        for (var i = 0; i < sensores.length; i++) {
            ids.push(sensores[i].id);
        }

        if (req.query.data && !dataValida(req.query.data)) {
            return res.status(400).json({ mensagem: "Data inválida." });
        }

        // sem data escolhida: usa o dia da leitura mais recente
        var data = req.query.data;
        if (!data) {
            var ultimasAteAgora = await ultimasPorSensor(ids, empresa.agora);
            var ultimaGeral = maisRecente(ultimasAteAgora, ids);
            data = ultimaGeral ? ultimaGeral.slice(0, 10) : empresa.hoje;
        }
        var ehHoje = data == empresa.hoje;

        var limiteLeitura = ehHoje ? empresa.agora : data + " 23:59:59";
        var ultimas = await ultimasPorSensor(ids, limiteLeitura);
        var series = await seriesPorSensor(ids, data, data);

        var grafico;
        if (req.query.visao == "temporeal") {
            var fim = maisRecente(ultimas, ids);
            var leituras = [];
            if (fim && fim.startsWith(data)) {
                var inicio = calculo.paraTexto(calculo.paraSegundos(fim) - regras.JANELA_TEMPO_REAL_MIN * 60);
                var leiturasBanco = await dashboardModel.buscarLeituras(ids, inicio, fim);
                for (var l = 0; l < leiturasBanco.length; l++) {
                    leituras.push({
                        fkSensor: leiturasBanco[l].fkSensor,
                        valor: Number(leiturasBanco[l].valorPPFD),
                        dataHora: leiturasBanco[l].dataHora
                    });
                }
            }
            grafico = calculo.agruparTempoReal(leituras, ids);
        } else {
            grafico = calculo.agruparDia(series, ids);
        }

        var sensoresResposta = [];
        for (var s = 0; s < sensores.length; s++) {
            var sensor = sensores[s];
            var ultima = ultimas[sensor.id] || null;
            var parado = ehHoje
                ? calculo.semDados(ultima, empresa.agora)
                : ultima == null || !ultima.dataHora.startsWith(data);

            var situacao = "inativo";
            if (sensor.ativo) {
                situacao = parado ? "semdados" : calculo.classificar(ultima.valor, estufa.parametro);
            }

            var serieSensor = series[sensor.id] || [];
            var desvios = calculo.montarEpisodios(serieSensor, estufa.parametro, empresa.agora);

            sensoresResposta.push({
                id: sensor.id,
                nome: sensor.nome,
                zona: sensor.zona,
                ativo: sensor.ativo,
                ultimaLeitura: ultima,
                situacao: situacao,
                dli: calculo.calcularDLI(serieSensor),
                desvios: desvios
            });
        }

        res.status(200).json({
            agora: empresa.agora,
            hoje: empresa.hoje,
            data: data,
            estufa: { id: estufa.id, nome: estufa.nome },
            parametro: estufa.parametro,
            sensores: sensoresResposta,
            grafico: grafico
        });
    } catch (erro) {
        console.log("Erro ao detalhar estufa:", erro.sqlMessage || erro);
        res.status(500).json({ mensagem: "Erro ao consultar o banco de dados." });
    }
}

async function visaoGeral(req, res) {
    try {
        if (!idValido(req.params.idEmpresa)) {
            return res.status(400).json({ mensagem: "Empresa inválida." });
        }

        var empresa = await carregarEmpresa(req.params.idEmpresa);
        var ids = [];
        var totalSensoresAtivos = 0;
        for (var i = 0; i < empresa.sensores.length; i++) {
            ids.push(empresa.sensores[i].id);
            if (empresa.sensores[i].ativo) {
                totalSensoresAtivos++;
            }
        }

        var inicioSemana = calculo.somarDias(empresa.hoje, -6);
        var inicioAnterior = calculo.somarDias(empresa.hoje, -13);

        var ultimas = await ultimasPorSensor(ids, empresa.agora);
        var series = await seriesPorSensor(ids, inicioAnterior, empresa.hoje);

        // resumo de cada estufa cadastrada (cards "Suas estufas" da visão geral)
        var resumoPorEstufa = {};
        for (var r = 0; r < empresa.estufas.length; r++) {
            var estufaResumo = empresa.estufas[r];
            resumoPorEstufa[estufaResumo.id] = {
                id: estufaResumo.id,
                nome: estufaResumo.nome,
                fase: estufaResumo.parametro.fase,
                ppfdMinimo: estufaResumo.parametro.ppfdMinimo,
                ppfdMaximo: estufaResumo.parametro.ppfdMaximo,
                totalSensores: 0,
                sensoresAtivos: 0,
                somaValores: 0,
                comLeitura: 0,
                alto: 0,
                baixo: 0,
                semDados: 0
            };
        }

        var problemas = [];
        for (var s = 0; s < empresa.sensores.length; s++) {
            var sensor = empresa.sensores[s];
            var resumo = resumoPorEstufa[sensor.idEstufa];
            if (resumo) {
                resumo.totalSensores++;
            }
            if (!sensor.ativo) {
                continue;
            }
            var estufa = buscarEstufaDaEmpresa(empresa, sensor.idEstufa);
            if (!estufa) {
                continue;
            }

            var ultima = ultimas[sensor.id] || null;
            var situacao = calculo.semDados(ultima, empresa.agora)
                ? "semdados"
                : calculo.classificar(ultima.valor, estufa.parametro);

            resumo.sensoresAtivos++;
            if (situacao == "semdados") {
                resumo.semDados++;
            } else {
                resumo.somaValores += ultima.valor;
                resumo.comLeitura++;
                if (situacao == "alto") {
                    resumo.alto++;
                } else if (situacao == "baixo") {
                    resumo.baixo++;
                }
            }

            if (situacao != "normal") {
                var episodios = calculo.montarEpisodios(series[sensor.id] || [], estufa.parametro, empresa.agora);
                var minutosForaHoje = 0;
                var episodioAtual = null;

                for (var e = 0; e < episodios.length; e++) {
                    if (episodios[e].data == empresa.hoje) {
                        minutosForaHoje += episodios[e].duracao;
                        if (episodios[e].status == "Ativo") {
                            episodioAtual = episodios[e];
                        }
                    }
                }

                var minutosParado = ultima
                    ? (calculo.paraSegundos(empresa.agora) - calculo.paraSegundos(ultima.dataHora)) / 60
                    : Number.MAX_SAFE_INTEGER;

                problemas.push({
                    idEstufa: estufa.id,
                    estufa: estufa.nome,
                    sensor: sensor.nome,
                    zona: sensor.zona,
                    tipo: situacao,
                    valor: situacao == "semdados" ? null : ultima.valor,
                    limite: situacao == "alto" ? estufa.parametro.ppfdMaximo : estufa.parametro.ppfdMinimo,
                    prioridade: calculo.prioridade(situacao, ultima ? ultima.valor : null, estufa.parametro),
                    minutosForaHoje: minutosForaHoje,
                    tempoComProblema: situacao == "semdados" ? minutosParado : (episodioAtual ? episodioAtual.duracao : 0),
                    ultimaLeitura: ultima ? ultima.dataHora : null
                });
            }
        }

        // mais crítico primeiro; empate: há mais tempo com problema
        problemas.sort(function (a, b) {
            if (a.prioridade != b.prioridade) {
                return a.prioridade == "Crítico" ? -1 : 1;
            }
            return b.tempoComProblema - a.tempoComProblema;
        });

        var semana = montarAlertas(empresa, series, ultimas, inicioSemana, empresa.hoje);
        var semanaAnteriorTodos = montarAlertas(empresa, series, ultimas, inicioAnterior, calculo.somarDias(empresa.hoje, -7));

        var alertasSemanaLuz = 0;
        for (var w = 0; w < semana.length; w++) {
            if (semana[w].tipo != "semdados") {
                alertasSemanaLuz++;
            }
        }

        var alertasAnteriorLuz = 0;
        for (var a = 0; a < semanaAnteriorTodos.length; a++) {
            if (semanaAnteriorTodos[a].tipo != "semdados") {
                alertasAnteriorLuz++;
            }
        }

        var estufaComMaisAlertas = null;
        for (var k = 0; k < empresa.estufas.length; k++) {
            var est = empresa.estufas[k];
            var totalEstufa = 0;
            var ativosEstufa = 0;
            for (var m = 0; m < semana.length; m++) {
                if (semana[m].idEstufa == est.id) {
                    totalEstufa++;
                    if (semana[m].status == "Ativo") {
                        ativosEstufa++;
                    }
                }
            }
            if (totalEstufa > 0) {
                if (
                    estufaComMaisAlertas == null ||
                    totalEstufa > estufaComMaisAlertas.total ||
                    (totalEstufa == estufaComMaisAlertas.total && ativosEstufa > estufaComMaisAlertas.ativos)
                ) {
                    estufaComMaisAlertas = {
                        nome: est.nome,
                        total: totalEstufa,
                        ativos: ativosEstufa
                    };
                }
            }
        }

        var estufasResumo = [];
        for (var q = 0; q < empresa.estufas.length; q++) {
            var item = resumoPorEstufa[empresa.estufas[q].id];
            estufasResumo.push({
                id: item.id,
                nome: item.nome,
                fase: item.fase,
                ppfdMinimo: item.ppfdMinimo,
                ppfdMaximo: item.ppfdMaximo,
                totalSensores: item.totalSensores,
                sensoresAtivos: item.sensoresAtivos,
                media: item.comLeitura > 0 ? Math.round(item.somaValores / item.comLeitura) : null,
                alto: item.alto,
                baixo: item.baixo,
                semDados: item.semDados
            });
        }

        res.status(200).json({
            agora: empresa.agora,
            estufas: estufasResumo,
            totalEstufas: empresa.estufas.length,
            totalSensores: totalSensoresAtivos,
            problemas: problemas,
            estufaComMaisAlertas: estufaComMaisAlertas,
            alertasSemana: alertasSemanaLuz,
            alertasSemanaAnterior: alertasAnteriorLuz
        });
    } catch (erro) {
        console.log("Erro na visão geral:", erro.sqlMessage || erro);
        res.status(500).json({ mensagem: "Erro ao consultar o banco de dados." });
    }
}

async function historico(req, res) {
    try {
        if (!idValido(req.params.idEmpresa)) {
            return res.status(400).json({ mensagem: "Empresa inválida." });
        }

        var empresa = await carregarEmpresa(req.params.idEmpresa);
        var ids = [];
        for (var i = 0; i < empresa.sensores.length; i++) {
            ids.push(empresa.sensores[i].id);
        }

        var ultimas = await ultimasPorSensor(ids, empresa.agora);

        var inicio = req.query.inicio;
        var fim = req.query.fim;
        if ((inicio && !dataValida(inicio)) || (fim && !dataValida(fim))) {
            return res.status(400).json({ mensagem: "Data inválida." });
        }
        if (!fim) {
            var ultima = maisRecente(ultimas, ids);
            fim = ultima ? ultima.slice(0, 10) : empresa.hoje;
        }
        if (!inicio) {
            inicio = calculo.somarDias(fim, -6);
        }
        if (inicio > fim) {
            return res.status(400).json({ mensagem: "A data inicial não pode ser maior que a data final." });
        }
        var dias = (calculo.paraSegundos(fim) - calculo.paraSegundos(inicio)) / 86400 + 1;
        if (dias > regras.MAXIMO_DIAS_HISTORICO) {
            return res.status(400).json({
                mensagem: "Escolha um período de no máximo " + regras.MAXIMO_DIAS_HISTORICO + " dias."
            });
        }

        var series = await seriesPorSensor(ids, inicio, fim);

        var listaEstufas = [];
        for (var e = 0; e < empresa.estufas.length; e++) {
            listaEstufas.push({ id: empresa.estufas[e].id, nome: empresa.estufas[e].nome });
        }

        var zonas = [];
        for (var z = 0; z < empresa.sensores.length; z++) {
            var zona = empresa.sensores[z].zona;
            if (zona && zonas.indexOf(zona) == -1) {
                zonas.push(zona);
            }
        }

        res.status(200).json({
            inicio: inicio,
            fim: fim,
            estufas: listaEstufas,
            zonas: zonas,
            alertas: montarAlertas(empresa, series, ultimas, inicio, fim)
        });
    } catch (erro) {
        console.log("Erro no histórico:", erro.sqlMessage || erro);
        res.status(500).json({ mensagem: "Erro ao consultar o banco de dados." });
    }
}

async function salvarParametros(req, res) {
    try {
        if (!idValido(req.params.idEmpresa)) {
            return res.status(400).json({ mensagem: "Empresa inválida." });
        }

        var empresa = await carregarEmpresa(req.params.idEmpresa);
        var estufa = buscarEstufaDaEmpresa(empresa, req.params.idEstufa);
        if (!estufa) {
            return res.status(404).json({ mensagem: "Estufa não encontrada para esta empresa." });
        }

        var corpo = req.body || {};

        var usuario = [];
        if (Number.isInteger(corpo.idUsuario)) {
            usuario = await dashboardModel.buscarPerfilUsuario(corpo.idUsuario);
        }
        if (usuario.length == 0 || Number(usuario[0].perfil) != 1) {
            return res.status(403).json({ mensagem: "Somente o administrador pode alterar as configurações." });
        }

        var minimo = corpo.ppfdMinimo;
        var maximo = corpo.ppfdMaximo;
        var meta = corpo.metaDLI;

        if (!Number.isInteger(minimo) || !Number.isInteger(maximo) || typeof meta != "number") {
            return res.status(400).json({
                mensagem: "Preencha todos os campos. Os limites de PPFD devem ser números inteiros."
            });
        }
        if (minimo < 0 || meta < 0 || meta > 999.99 || maximo > 100000) {
            return res.status(400).json({ mensagem: "Há valores fora do intervalo permitido." });
        }
        if (minimo >= maximo) {
            return res.status(400).json({ mensagem: "O PPFD mínimo deve ser menor que o PPFD máximo." });
        }

        var fasesBanco = await dashboardModel.buscarFases();
        var faseEncontrada = null;
        for (var i = 0; i < fasesBanco.length; i++) {
            if (fasesBanco[i].nome == corpo.fase) {
                faseEncontrada = fasesBanco[i];
                break;
            }
        }
        if (!faseEncontrada) {
            return res.status(400).json({ mensagem: "Fase de desenvolvimento inválida." });
        }

        var existente = await dashboardModel.buscarParametro(estufa.id, faseEncontrada.idFase);
        if (existente.length > 0) {
            await dashboardModel.atualizarParametro(estufa.id, faseEncontrada.idFase, minimo, maximo, meta);
        } else {
            await dashboardModel.inserirParametro(estufa.id, faseEncontrada.idFase, minimo, maximo, meta);
        }
        await dashboardModel.atualizarFaseEstufa(estufa.id, faseEncontrada.idFase);

        res.status(200).json({ mensagem: "Parâmetros salvos." });
    } catch (erro) {
        console.log("Erro ao salvar parâmetros:", erro.sqlMessage || erro);
        res.status(500).json({ mensagem: "Erro ao consultar o banco de dados." });
    }
}

/* ---------- cadastro de estufas e sensores (tela de Configurações) ---------- */

// Retorna true se o idUsuario enviado pela tela for de um administrador
async function ehAdministrador(corpo) {
    if (!Number.isInteger(corpo.idUsuario)) {
        return false;
    }
    var usuario = await dashboardModel.buscarPerfilUsuario(corpo.idUsuario);
    return usuario.length > 0 && Number(usuario[0].perfil) == 1;
}

// Retorna a mensagem de erro dos limites, ou "" se estiver tudo certo
function validarLimites(minimo, maximo, meta) {
    if (!Number.isInteger(minimo) || !Number.isInteger(maximo) || typeof meta != "number") {
        return "Preencha todos os campos. Os limites de PPFD devem ser números inteiros.";
    }
    if (minimo < 0 || meta < 0 || meta > 999.99 || maximo > 100000) {
        return "Há valores fora do intervalo permitido.";
    }
    if (minimo >= maximo) {
        return "O PPFD mínimo deve ser menor que o PPFD máximo.";
    }
    return "";
}

async function buscarFasePorNome(nome) {
    var fasesBanco = await dashboardModel.buscarFases();
    for (var i = 0; i < fasesBanco.length; i++) {
        if (fasesBanco[i].nome == nome) {
            return fasesBanco[i];
        }
    }
    return null;
}

// Cria a estufa e já grava os limites da fase inicial (sem eles a estufa não aparece nas telas)
async function criarEstufa(req, res) {
    try {
        if (!idValido(req.params.idEmpresa)) {
            return res.status(400).json({ mensagem: "Empresa inválida." });
        }

        var corpo = req.body || {};
        if (!(await ehAdministrador(corpo))) {
            return res.status(403).json({ mensagem: "Somente o administrador pode cadastrar estufas." });
        }

        var nome = corpo.nome ? String(corpo.nome).trim() : "";
        if (nome == "" || nome.length > 45) {
            return res.status(400).json({ mensagem: "Informe um nome para a estufa (até 45 caracteres)." });
        }

        var sombreamento = null;
        if (corpo.sombreamento !== null && corpo.sombreamento !== undefined && corpo.sombreamento !== "") {
            sombreamento = Number(corpo.sombreamento);
            if (isNaN(sombreamento) || sombreamento < 0 || sombreamento > 100) {
                return res.status(400).json({ mensagem: "O sombreamento deve ser entre 0 e 100%." });
            }
        }

        var erroLimites = validarLimites(corpo.ppfdMinimo, corpo.ppfdMaximo, corpo.metaDLI);
        if (erroLimites != "") {
            return res.status(400).json({ mensagem: erroLimites });
        }

        var fase = await buscarFasePorNome(corpo.fase);
        if (!fase) {
            return res.status(400).json({ mensagem: "Fase de desenvolvimento inválida." });
        }

        var resultado = await dashboardModel.inserirEstufa(nome, sombreamento, Number(req.params.idEmpresa), fase.idFase);
        var idEstufa = resultado.insertId;
        await dashboardModel.inserirParametro(idEstufa, fase.idFase, corpo.ppfdMinimo, corpo.ppfdMaximo, corpo.metaDLI);

        res.status(201).json({ mensagem: "Estufa criada.", idEstufa: idEstufa });
    } catch (erro) {
        console.log("Erro ao criar estufa:", erro.sqlMessage || erro);
        res.status(500).json({ mensagem: "Erro ao consultar o banco de dados." });
    }
}

async function criarSensor(req, res) {
    try {
        if (!idValido(req.params.idEmpresa)) {
            return res.status(400).json({ mensagem: "Empresa inválida." });
        }

        var corpo = req.body || {};
        if (!(await ehAdministrador(corpo))) {
            return res.status(403).json({ mensagem: "Somente o administrador pode adicionar sensores." });
        }

        var empresa = await carregarEmpresa(req.params.idEmpresa);
        var estufa = buscarEstufaDaEmpresa(empresa, req.params.idEstufa);
        if (!estufa) {
            return res.status(404).json({ mensagem: "Estufa não encontrada para esta empresa." });
        }

        var nome = corpo.nome ? String(corpo.nome).trim() : "";
        if (nome == "" || nome.length > 45) {
            return res.status(400).json({ mensagem: "Informe um nome para o sensor (até 45 caracteres)." });
        }

        var resultado = await dashboardModel.inserirSensor(nome, estufa.id);
        res.status(201).json({ mensagem: "Sensor adicionado.", idSensor: resultado.insertId });
    } catch (erro) {
        console.log("Erro ao criar sensor:", erro.sqlMessage || erro);
        res.status(500).json({ mensagem: "Erro ao consultar o banco de dados." });
    }
}

// Liga ou desliga o sensor. Sensor inativo não recebe leituras do dat-acqu-ino
async function alterarStatusSensor(req, res) {
    try {
        if (!idValido(req.params.idEmpresa) || !idValido(req.params.idSensor)) {
            return res.status(400).json({ mensagem: "Sensor inválido." });
        }

        var corpo = req.body || {};
        if (!(await ehAdministrador(corpo))) {
            return res.status(403).json({ mensagem: "Somente o administrador pode alterar sensores." });
        }
        if (corpo.status != "ativo" && corpo.status != "inativo") {
            return res.status(400).json({ mensagem: "Status inválido." });
        }

        var empresa = await carregarEmpresa(req.params.idEmpresa);
        var encontrado = false;
        for (var i = 0; i < empresa.sensores.length; i++) {
            if (empresa.sensores[i].id == req.params.idSensor) {
                encontrado = true;
            }
        }
        if (!encontrado) {
            return res.status(404).json({ mensagem: "Sensor não encontrado para esta empresa." });
        }

        await dashboardModel.atualizarStatusSensor(Number(req.params.idSensor), corpo.status);
        res.status(200).json({ mensagem: "Status do sensor atualizado." });
    } catch (erro) {
        console.log("Erro ao alterar sensor:", erro.sqlMessage || erro);
        res.status(500).json({ mensagem: "Erro ao consultar o banco de dados." });
    }
}

module.exports = {
    listarEstufas,
    detalharEstufa,
    visaoGeral,
    historico,
    salvarParametros,
    criarEstufa,
    criarSensor,
    alterarStatusSensor
};
