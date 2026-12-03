var dashboardModel = require("../models/dashboardModel");
var calculo = require("../services/monitoramento");
var regras = require("../services/regras");

/* ---------- funções de apoio ---------- */

function erroHttp(status, mensagem) {
    var erro = new Error(mensagem);
    erro.status = status;
    return erro;
}

// evita repetir o try/catch em todas as rotas
function responder(funcao) {
    return async function (req, res) {
        try {
            res.status(200).json(await funcao(req));
        } catch (erro) {
            if (!erro.status) {
                console.log("Erro no dashboard:", erro.sqlMessage || erro);
            }
            res.status(erro.status || 500).json({
                mensagem: erro.status ? erro.message : "Erro ao consultar o banco de dados."
            });
        }
    };
}

function dataValida(texto) {
    return /^\d{4}-\d{2}-\d{2}$/.test(texto || "") &&
        calculo.paraTexto(calculo.paraSegundos(texto)).startsWith(texto);
}

async function carregarEmpresa(idEmpresa) {
    if (!/^\d+$/.test(idEmpresa)) {
        throw erroHttp(400, "Empresa inválida.");
    }
    var agora = (await dashboardModel.buscarAgora())[0].agora;
    var estufas = await dashboardModel.buscarEstufas(Number(idEmpresa));
    var sensores = await dashboardModel.buscarSensores(Number(idEmpresa));

    return {
        agora: agora,
        hoje: agora.slice(0, 10),
        estufas: estufas.map(function (e) {
            return {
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
            };
        }),
        sensores: sensores.map(function (s) {
            return {
                id: s.idSensor,
                nome: s.nome,
                zona: s.zona || null,
                ativo: String(s.status_sensor || "").toLowerCase() === "ativo",
                idEstufa: s.fkEstufa
            };
        })
    };
}

function buscarEstufaDaEmpresa(empresa, idEstufa) {
    var estufa = empresa.estufas.find(function (e) { return e.id == idEstufa; });
    if (!estufa) {
        throw erroHttp(404, "Estufa não encontrada para esta empresa.");
    }
    return estufa;
}

async function ultimasPorSensor(ids, ate) {
    var mapa = {};
    if (ids.length > 0) {
        (await dashboardModel.buscarUltimasLeituras(ids, ate)).forEach(function (l) {
            mapa[l.fkSensor] = { valor: Number(l.valorPPFD), dataHora: l.dataHora };
        });
    }
    return mapa;
}

async function seriesPorSensor(ids, dataInicio, dataFim) {
    var mapa = {};
    if (ids.length > 0) {
        var linhas = await dashboardModel.buscarSeriePorMinuto(ids, dataInicio + " 00:00:00", dataFim + " 23:59:59");
        linhas.forEach(function (l) {
            mapa[l.fkSensor] = mapa[l.fkSensor] || [];
            mapa[l.fkSensor].push({ minuto: l.minuto, media: Number(l.media), quantidade: Number(l.quantidade) });
        });
    }
    return mapa;
}

function maisRecente(ultimas) {
    return Object.values(ultimas).map(function (u) { return u.dataHora; }).sort().pop() || null;
}

// alertas de um período, para o histórico e a visão geral
function montarAlertas(empresa, series, ultimas, inicio, fim) {
    var alertas = [];

    empresa.sensores.forEach(function (sensor) {
        var estufa = buscarEstufaDaEmpresa(empresa, sensor.idEstufa);
        var ultima = ultimas[sensor.id];
        var base = {
            idEstufa: estufa.id,
            estufa: estufa.nome,
            idSensor: sensor.id,
            sensor: sensor.nome,
            zona: sensor.zona
        };

        calculo.montarEpisodios(series[sensor.id] || [], estufa.parametro, empresa.agora).forEach(function (e) {
            if (e.data >= inicio && e.data <= fim) {
                if (!sensor.ativo && e.status == "Ativo") {
                    e.status = "Encerrado";
                }
                alertas.push(Object.assign({}, base, e));
            }
        });

        // sensor ativo que parou de enviar leituras
        if (sensor.ativo && ultima && calculo.semDados(ultima, empresa.agora)) {
            var dataParada = ultima.dataHora.slice(0, 10);
            if (dataParada <= fim && (dataParada >= inicio || fim >= empresa.hoje)) {
                alertas.push(Object.assign({}, base, {
                    tipo: "semdados",
                    data: dataParada,
                    inicio: ultima.dataHora.slice(11, 16),
                    duracao: Math.round((calculo.paraSegundos(empresa.agora) - calculo.paraSegundos(ultima.dataHora)) / 60),
                    valor: null,
                    status: "Ativo"
                }));
            }
        }
    });

    return alertas.sort(function (a, b) {
        return (b.data + b.inicio).localeCompare(a.data + a.inicio);
    });
}

/* ---------- rotas ---------- */

var listarEstufas = responder(async function (req) {
    var empresa = await carregarEmpresa(req.params.idEmpresa);
    var fases = await dashboardModel.buscarFases();
    var idsEstufas = empresa.estufas.map(function (e) { return e.id; });
    var parametrosSalvos = idsEstufas.length > 0
        ? await dashboardModel.buscarParametrosEstufas(idsEstufas) : [];

    var parametrosPorEstufa = {};
    parametrosSalvos.forEach(function (p) {
        parametrosPorEstufa[p.fkEstufa] = parametrosPorEstufa[p.fkEstufa] || {};
        parametrosPorEstufa[p.fkEstufa][p.fase] = {
            ppfdMinimo: Number(p.ppfdMinimo),
            ppfdMaximo: Number(p.ppfdMaximo),
            metaDLI: Number(p.metaDLI),
            fase: p.fase
        };
    });

    var nomesFases = fases.map(function (f) { return f.nome; });

    return empresa.estufas.map(function (e) {
        return {
            id: e.id,
            nome: e.nome,
            parametro: e.parametro,
            parametrosPorFase: parametrosPorEstufa[e.id] || {},
            fases: nomesFases,
            sensores: empresa.sensores.filter(function (s) { return s.idEstufa == e.id; })
        };
    });
});

// página "Estufas e sensores"
var detalharEstufa = responder(async function (req) {
    var empresa = await carregarEmpresa(req.params.idEmpresa);
    var estufa = buscarEstufaDaEmpresa(empresa, req.params.idEstufa);
    var sensores = empresa.sensores.filter(function (s) { return s.idEstufa == estufa.id; });
    var ids = sensores.map(function (s) { return s.id; });

    if (req.query.data && !dataValida(req.query.data)) {
        throw erroHttp(400, "Data inválida.");
    }

    // sem data escolhida: usa o dia da leitura mais recente
    var data = req.query.data;
    if (!data) {
        var ultimaGeral = maisRecente(await ultimasPorSensor(ids, empresa.agora));
        data = ultimaGeral ? ultimaGeral.slice(0, 10) : empresa.hoje;
    }
    var ehHoje = data == empresa.hoje;

    var ultimas = await ultimasPorSensor(ids, ehHoje ? empresa.agora : data + " 23:59:59");
    var series = await seriesPorSensor(ids, data, data);

    var grafico;
    if (req.query.visao == "temporeal") {
        var fim = maisRecente(ultimas);
        var leituras = [];
        if (fim && fim.startsWith(data)) {
            var inicio = calculo.paraTexto(calculo.paraSegundos(fim) - regras.JANELA_TEMPO_REAL_MIN * 60);
            leituras = (await dashboardModel.buscarLeituras(ids, inicio, fim)).map(function (l) {
                return { fkSensor: l.fkSensor, valor: Number(l.valorPPFD), dataHora: l.dataHora };
            });
        }
        grafico = calculo.agruparTempoReal(leituras, ids);
    } else {
        grafico = calculo.agruparDia(series, ids);
    }

    return {
        agora: empresa.agora,
        hoje: empresa.hoje,
        data: data,
        estufa: { id: estufa.id, nome: estufa.nome },
        parametro: estufa.parametro,
        sensores: sensores.map(function (sensor) {
            var ultima = ultimas[sensor.id] || null;
            // hoje: situação neste momento. Dias anteriores: situação na última leitura do dia.
            var parado = ehHoje
                ? calculo.semDados(ultima, empresa.agora)
                : ultima == null || !ultima.dataHora.startsWith(data);
            var situacao = "inativo";
            if (sensor.ativo) {
                situacao = parado ? "semdados" : calculo.classificar(ultima.valor, estufa.parametro);
            }
            var desvios = calculo.montarEpisodios(series[sensor.id] || [], estufa.parametro, empresa.agora);

            return {
                id: sensor.id,
                nome: sensor.nome,
                zona: sensor.zona,
                ativo: sensor.ativo,
                ultimaLeitura: ultima,
                situacao: situacao,
                dli: calculo.calcularDLI(series[sensor.id] || []),
                desvios: desvios
            };
        }),
        grafico: grafico
    };
});

var visaoGeral = responder(async function (req) {
    var empresa = await carregarEmpresa(req.params.idEmpresa);
    var ids = empresa.sensores.map(function (s) { return s.id; });
    var inicioSemana = calculo.somarDias(empresa.hoje, -6);
    var inicioAnterior = calculo.somarDias(empresa.hoje, -13);

    var ultimas = await ultimasPorSensor(ids, empresa.agora);
    var series = await seriesPorSensor(ids, inicioAnterior, empresa.hoje);

    var problemas = [];
    empresa.sensores.filter(function (s) { return s.ativo; }).forEach(function (sensor) {
        var estufa = buscarEstufaDaEmpresa(empresa, sensor.idEstufa);
        var ultima = ultimas[sensor.id] || null;
        var situacao = calculo.semDados(ultima, empresa.agora)
            ? "semdados"
            : calculo.classificar(ultima.valor, estufa.parametro);

        if (situacao != "normal") {
            var foraHoje = calculo.montarEpisodios(series[sensor.id] || [], estufa.parametro, empresa.agora)
                .filter(function (e) { return e.data == empresa.hoje; });
            var atual = foraHoje.find(function (e) { return e.status == "Ativo"; });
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
                prioridade: calculo.prioridade(situacao, ultima && ultima.valor, estufa.parametro),
                minutosForaHoje: foraHoje.reduce(function (t, e) { return t + e.duracao; }, 0),
                tempoComProblema: situacao == "semdados" ? minutosParado : (atual ? atual.duracao : 0),
                ultimaLeitura: ultima ? ultima.dataHora : null
            });
        }
    });

    // mais crítico primeiro; empate: há mais tempo com problema
    problemas.sort(function (a, b) {
        if (a.prioridade != b.prioridade) {
            return a.prioridade == "Crítico" ? -1 : 1;
        }
        return b.tempoComProblema - a.tempoComProblema;
    });

    var semana = montarAlertas(empresa, series, ultimas, inicioSemana, empresa.hoje);
    var anterior = montarAlertas(empresa, series, ultimas, inicioAnterior, calculo.somarDias(empresa.hoje, -7))
        .filter(function (a) { return a.tipo != "semdados"; });

    var porEstufa = empresa.estufas.map(function (e) {
        var daEstufa = semana.filter(function (a) { return a.idEstufa == e.id; });
        return {
            nome: e.nome,
            total: daEstufa.length,
            ativos: daEstufa.filter(function (a) { return a.status == "Ativo"; }).length
        };
    }).sort(function (a, b) {
        return b.total - a.total || b.ativos - a.ativos;
    });

    return {
        agora: empresa.agora,
        totalEstufas: empresa.estufas.length,
        totalSensores: empresa.sensores.filter(function (s) { return s.ativo; }).length,
        problemas: problemas,
        estufaComMaisAlertas: porEstufa.length > 0 && porEstufa[0].total > 0 ? porEstufa[0] : null,
        // comparação só entre alertas de luz (não há histórico de "sem dados")
        alertasSemana: semana.filter(function (a) { return a.tipo != "semdados"; }).length,
        alertasSemanaAnterior: anterior.length
    };
});

var historico = responder(async function (req) {
    var empresa = await carregarEmpresa(req.params.idEmpresa);
    var ids = empresa.sensores.map(function (s) { return s.id; });
    var ultimas = await ultimasPorSensor(ids, empresa.agora);

    var inicio = req.query.inicio;
    var fim = req.query.fim;
    if ((inicio && !dataValida(inicio)) || (fim && !dataValida(fim))) {
        throw erroHttp(400, "Data inválida.");
    }
    if (!fim) {
        var ultima = maisRecente(ultimas);
        fim = ultima ? ultima.slice(0, 10) : empresa.hoje;
    }
    if (!inicio) {
        inicio = calculo.somarDias(fim, -6);
    }
    if (inicio > fim) {
        throw erroHttp(400, "A data inicial não pode ser maior que a data final.");
    }
    var dias = (calculo.paraSegundos(fim) - calculo.paraSegundos(inicio)) / 86400 + 1;
    if (dias > regras.MAXIMO_DIAS_HISTORICO) {
        throw erroHttp(400, "Escolha um período de no máximo " + regras.MAXIMO_DIAS_HISTORICO + " dias.");
    }

    var series = await seriesPorSensor(ids, inicio, fim);

    return {
        inicio: inicio,
        fim: fim,
        estufas: empresa.estufas.map(function (e) { return { id: e.id, nome: e.nome }; }),
        zonas: Array.from(new Set(empresa.sensores.map(function (s) { return s.zona; }).filter(Boolean))),
        alertas: montarAlertas(empresa, series, ultimas, inicio, fim)
    };
});

var salvarParametros = responder(async function (req) {
    var empresa = await carregarEmpresa(req.params.idEmpresa);
    var estufa = buscarEstufaDaEmpresa(empresa, req.params.idEstufa);
    var corpo = req.body || {};

    var usuario = Number.isInteger(corpo.idUsuario)
        ? await dashboardModel.buscarPerfilUsuario(corpo.idUsuario) : [];
    if (usuario.length == 0 || Number(usuario[0].perfil) !== 1) {
        throw erroHttp(403, "Somente o administrador pode alterar as configurações.");
    }
    var minimo = corpo.ppfdMinimo;
    var maximo = corpo.ppfdMaximo;
    var meta = corpo.metaDLI;

    if (!Number.isInteger(minimo) || !Number.isInteger(maximo) || typeof meta != "number") {
        throw erroHttp(400, "Preencha todos os campos. Os limites de PPFD devem ser números inteiros.");
    }
    if (minimo < 0 || meta < 0 || meta > 999.99 || maximo > 100000) {
        throw erroHttp(400, "Há valores fora do intervalo permitido.");
    }
    if (minimo >= maximo) {
        throw erroHttp(400, "O PPFD mínimo deve ser menor que o PPFD máximo.");
    }

    var fases = await dashboardModel.buscarFases();
    var faseEncontrada = fases.find(function (f) { return f.nome === corpo.fase; });
    if (!faseEncontrada) {
        throw erroHttp(400, "Fase de desenvolvimento inválida.");
    }

    await dashboardModel.salvarParametroEstufa(estufa.id, faseEncontrada.idFase, minimo, maximo, meta);
    return { mensagem: "Parâmetros salvos." };
});

module.exports = {
    listarEstufas,
    detalharEstufa,
    visaoGeral,
    historico,
    salvarParametros
};
