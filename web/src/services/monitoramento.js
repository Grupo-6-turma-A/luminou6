// Cálculos do dashboard. Não acessa o banco: recebe as leituras e devolve os resultados.
// Datas são textos "AAAA-MM-DD HH:MM:SS" no horário do banco, para não sofrer com fuso.
var regras = require("./regras");

function paraSegundos(texto) {
    var p = texto.split(/[- :]/).map(Number);
    return Date.UTC(p[0], p[1] - 1, p[2], p[3] || 0, p[4] || 0, p[5] || 0) / 1000;
}

function paraTexto(segundos) {
    return new Date(segundos * 1000).toISOString().slice(0, 19).replace("T", " ");
}

function somarDias(data, dias) {
    return paraTexto(paraSegundos(data) + dias * 86400).slice(0, 10);
}

function minutoDoDia(texto) {
    return Number(texto.slice(11, 13)) * 60 + Number(texto.slice(14, 16));
}

function classificar(valor, parametro) {
    if (valor > parametro.ppfdMaximo) {
        return "alto";
    }
    if (valor < parametro.ppfdMinimo) {
        return "baixo";
    }
    return "normal";
}

function semDados(ultima, agora) {
    return ultima == null ||
        paraSegundos(agora) - paraSegundos(ultima.dataHora) > regras.SEM_DADOS_APOS_MIN * 60;
}

function prioridade(situacao, valor, parametro) {
    if (situacao == "semdados" ||
        (situacao == "alto" && valor > parametro.ppfdMaximo * (1 + regras.MARGEM_CRITICA)) ||
        (situacao == "baixo" && valor < parametro.ppfdMinimo * (1 - regras.MARGEM_CRITICA))) {
        return "Crítico";
    }
    return "Em atenção";
}

// DLI estimado = média de PPFD do dia x horas de luz x 3600 / 1.000.000
// serie: [{ minuto, media, quantidade }]
function calcularDLI(serie) {
    var soma = 0;
    var quantidade = 0;
    serie.forEach(function (ponto) {
        soma += ponto.media * ponto.quantidade;
        quantidade += ponto.quantidade;
    });
    if (quantidade == 0) {
        return null;
    }
    return (soma / quantidade) * regras.HORAS_DE_LUZ * 3600 / 1000000;
}

// Junta os minutos seguidos fora da faixa em "episódios" (alertas).
// serie: médias por minuto de UM sensor, em ordem de horário.
function montarEpisodios(serie, parametro, agora) {
    var episodios = [];
    var atual = null;
    var maximo = regras.INTERVALO_MAXIMO_MIN * 60;

    for (var i = 0; i < serie.length; i++) {
        var inicio = paraSegundos(serie[i].minuto);
        var proximo = serie[i + 1] ? paraSegundos(serie[i + 1].minuto) : null;
        var valor = Math.round(serie[i].media);
        var tipo = classificar(valor, parametro);
        var duracao = 60;

        if (proximo != null) {
            duracao = Math.min(proximo - inicio, maximo);
        }
        // o episódio não continua se mudou o dia
        if (atual && atual.data != serie[i].minuto.slice(0, 10)) {
            atual = null;
        }

        if (tipo == "normal") {
            if (atual) {
                atual.normalizou = true;
            }
            atual = null;
        } else {
            if (atual == null || atual.tipo != tipo || inicio - atual.fimSegundos > 0) {
                atual = {
                    tipo: tipo,
                    data: serie[i].minuto.slice(0, 10),
                    inicio: serie[i].minuto.slice(11, 16),
                    inicioMinuto: minutoDoDia(serie[i].minuto),
                    duracao: 0,
                    valor: valor,
                    normalizou: false,
                    contemUltima: false
                };
                episodios.push(atual);
            }
            atual.duracao += duracao / 60;
            atual.valor = tipo == "alto" ? Math.max(atual.valor, valor) : Math.min(atual.valor, valor);
            // se houve um intervalo maior que o máximo, o próximo ponto abre outro episódio
            atual.fimSegundos = inicio + duracao;
            if (proximo == null) {
                atual.contemUltima = paraSegundos(agora) - inicio <= (regras.SEM_DADOS_APOS_MIN + 1) * 60;
            }
        }
    }

    return episodios.map(function (e) {
        var status = "Encerrado";
        if (e.contemUltima) {
            status = "Ativo";
        } else if (e.normalizou) {
            status = "Resolvido";
        }
        return {
            tipo: e.tipo,
            data: e.data,
            inicio: e.inicio,
            inicioMinuto: e.inicioMinuto,
            duracao: Math.round(e.duracao),
            valor: e.valor,
            status: status
        };
    });
}

// Escolhe o agrupamento do gráfico do dia para ter no máximo ~60 pontos
function agruparDia(seriesPorSensor, idsSensores) {
    var minutos = [];
    idsSensores.forEach(function (id) {
        (seriesPorSensor[id] || []).forEach(function (p) {
            minutos.push(minutoDoDia(p.minuto));
        });
    });

    var passo = 1;
    if (minutos.length > 0) {
        var intervalo = Math.max.apply(null, minutos) - Math.min.apply(null, minutos);
        var opcoes = [1, 2, 5, 10, 15, 30, 60];
        passo = opcoes.find(function (o) { return intervalo / o <= 60; }) || 60;
    }

    var pontos = [];
    idsSensores.forEach(function (id) {
        (seriesPorSensor[id] || []).forEach(function (p) {
            var minuto = Math.floor(minutoDoDia(p.minuto) / passo) * passo;
            pontos.push({ id: id, chave: minuto, valor: p.media, peso: p.quantidade });
        });
    });

    return montarGrafico(pontos, idsSensores, function (minuto) {
        return doisDigitos(Math.floor(minuto / 60)) + ":" + doisDigitos(minuto % 60);
    }, passo == 1 ? "média por minuto" : "média a cada " + passo + " minutos");
}

function agruparTempoReal(leituras, idsSensores) {
    var passo = regras.PASSO_TEMPO_REAL_SEG;
    var pontos = leituras.map(function (l) {
        return { id: l.fkSensor, chave: Math.floor(paraSegundos(l.dataHora) / passo) * passo, valor: l.valor, peso: 1 };
    });
    return montarGrafico(pontos, idsSensores, function (segundos) {
        return paraTexto(segundos).slice(11, 19);
    }, "tempo real: janela de " + regras.JANELA_TEMPO_REAL_MIN + " min, um ponto a cada " + passo + " segundos");
}

function montarGrafico(pontos, idsSensores, rotular, descricao) {
    var chaves = Array.from(new Set(pontos.map(function (p) { return p.chave; })))
        .sort(function (a, b) { return a - b; });

    var series = idsSensores.map(function (id) {
        var somas = {};
        pontos.forEach(function (p) {
            if (p.id == id) {
                somas[p.chave] = somas[p.chave] || { soma: 0, peso: 0 };
                somas[p.chave].soma += p.valor * p.peso;
                somas[p.chave].peso += p.peso;
            }
        });
        return {
            idSensor: id,
            valores: chaves.map(function (c) {
                return somas[c] ? Math.round(somas[c].soma / somas[c].peso) : null;
            })
        };
    });

    return { rotulos: chaves.map(rotular), series: series, descricao: descricao };
}

function doisDigitos(n) {
    return String(n).padStart(2, "0");
}

module.exports = {
    paraSegundos,
    paraTexto,
    somarDias,
    classificar,
    semDados,
    prioridade,
    calcularDLI,
    montarEpisodios,
    agruparDia,
    agruparTempoReal
};
