// Cálculos do dashboard. Não acessa o banco: recebe as leituras e devolve os resultados.
// Datas são textos "AAAA-MM-DD HH:MM:SS" no horário do banco, para não sofrer com fuso.
var regras = require("./regras");

function doisDigitos(numero) {
    if (numero < 10) {
        return "0" + numero;
    }
    return String(numero);
}

// Converte "AAAA-MM-DD" ou "AAAA-MM-DD HH:MM:SS" para segundos
function paraSegundos(texto) {
    var partesDataHora = texto.split(" ");
    var data = partesDataHora[0].split("-");
    var hora = partesDataHora[1] ? partesDataHora[1].split(":") : [];

    var ano = Number(data[0]);
    var mes = Number(data[1]) - 1;
    var dia = Number(data[2]);
    var horas = Number(hora[0] || 0);
    var minutos = Number(hora[1] || 0);
    var segundos = Number(hora[2] || 0);

    return Date.UTC(ano, mes, dia, horas, minutos, segundos) / 1000;
}

// Converte segundos de volta para "AAAA-MM-DD HH:MM:SS"
function paraTexto(segundos) {
    var data = new Date(segundos * 1000);
    var ano = data.getUTCFullYear();
    var mes = doisDigitos(data.getUTCMonth() + 1);
    var dia = doisDigitos(data.getUTCDate());
    var horas = doisDigitos(data.getUTCHours());
    var minutos = doisDigitos(data.getUTCMinutes());
    var seg = doisDigitos(data.getUTCSeconds());

    return ano + "-" + mes + "-" + dia + " " + horas + ":" + minutos + ":" + seg;
}

function somarDias(data, dias) {
    var segundos = paraSegundos(data) + dias * 86400;
    return paraTexto(segundos).slice(0, 10);
}

function minutoDoDia(texto) {
    var horas = Number(texto.slice(11, 13));
    var minutos = Number(texto.slice(14, 16));
    return horas * 60 + minutos;
}

// Classifica uma leitura de PPFD em relação à faixa configurada da estufa
function classificar(valor, parametro) {
    if (valor > parametro.ppfdMaximo) {
        return "alto";
    }
    if (valor < parametro.ppfdMinimo) {
        return "baixo";
    }
    return "normal";
}

// Verifica se o sensor parou de enviar leituras há mais tempo que o limite configurado
function semDados(ultima, agora) {
    if (ultima == null) {
        return true;
    }
    var diferencaSegundos = paraSegundos(agora) - paraSegundos(ultima.dataHora);
    return diferencaSegundos > regras.SEM_DADOS_APOS_MIN * 60;
}

// Define se o problema é "Crítico" ou "Em atenção"
function prioridade(situacao, valor, parametro) {
    if (situacao == "semdados") {
        return "Crítico";
    }
    var limiteCriticoAlto = parametro.ppfdMaximo * (1 + regras.MARGEM_CRITICA);
    var limiteCriticoBaixo = parametro.ppfdMinimo * (1 - regras.MARGEM_CRITICA);

    if (situacao == "alto" && valor > limiteCriticoAlto) {
        return "Crítico";
    }
    if (situacao == "baixo" && valor < limiteCriticoBaixo) {
        return "Crítico";
    }
    return "Em atenção";
}

// DLI estimado = média de PPFD do dia x horas de luz x 3600 / 1.000.000
// serie: [{ minuto, media, quantidade }]
function calcularDLI(serie) {
    var soma = 0;
    var quantidade = 0;

    for (var i = 0; i < serie.length; i++) {
        soma += serie[i].media * serie[i].quantidade;
        quantidade += serie[i].quantidade;
    }

    if (quantidade == 0) {
        return null;
    }

    var mediaPPFD = soma / quantidade;
    return (mediaPPFD * regras.HORAS_DE_LUZ * 3600) / 1000000;
}

// Junta os minutos seguidos fora da faixa em "episódios" (alertas).
// serie: médias por minuto de UM sensor, em ordem de horário.
function montarEpisodios(serie, parametro, agora) {
    var episodios = [];
    var atual = null;
    var maximoSegundos = regras.INTERVALO_MAXIMO_MIN * 60;

    for (var i = 0; i < serie.length; i++) {
        var ponto = serie[i];
        var inicio = paraSegundos(ponto.minuto);
        var proximo = serie[i + 1] ? paraSegundos(serie[i + 1].minuto) : null;
        var valor = Math.round(ponto.media);
        var tipo = classificar(valor, parametro);
        var duracao = 60;

        if (proximo != null) {
            duracao = Math.min(proximo - inicio, maximoSegundos);
        }

        // O episódio não continua se mudou o dia
        var diaAtual = ponto.minuto.slice(0, 10);
        if (atual != null && atual.data != diaAtual) {
            atual = null;
        }

        if (tipo == "normal") {
            if (atual != null) {
                atual.normalizou = true;
            }
            atual = null;
        } else {
            var precisaNovo = atual == null || atual.tipo != tipo || inicio - atual.fimSegundos > 0;
            if (precisaNovo) {
                atual = {
                    tipo: tipo,
                    data: diaAtual,
                    inicio: ponto.minuto.slice(11, 16),
                    inicioMinuto: minutoDoDia(ponto.minuto),
                    duracao: 0,
                    valor: valor,
                    normalizou: false,
                    contemUltima: false,
                    fimSegundos: 0
                };
                episodios.push(atual);
            }

            atual.duracao += duracao / 60;
            if (tipo == "alto") {
                atual.valor = Math.max(atual.valor, valor);
            } else {
                atual.valor = Math.min(atual.valor, valor);
            }

            // Se houve um intervalo maior que o máximo, o próximo ponto abre outro episódio
            atual.fimSegundos = inicio + duracao;

            if (proximo == null) {
                var segundosDesdeInicio = paraSegundos(agora) - inicio;
                atual.contemUltima = segundosDesdeInicio <= (regras.SEM_DADOS_APOS_MIN + 1) * 60;
            }
        }
    }

    var resultado = [];
    for (var j = 0; j < episodios.length; j++) {
        var ep = episodios[j];
        var status = "Encerrado";
        if (ep.contemUltima) {
            status = "Ativo";
        } else if (ep.normalizou) {
            status = "Resolvido";
        }

        resultado.push({
            tipo: ep.tipo,
            data: ep.data,
            inicio: ep.inicio,
            inicioMinuto: ep.inicioMinuto,
            duracao: Math.round(ep.duracao),
            valor: ep.valor,
            status: status
        });
    }

    return resultado;
}

// Monta a estrutura de rótulos e séries consumida pelo Chart.js
function montarGrafico(pontos, idsSensores, rotular, descricao) {
    var chaves = [];
    for (var i = 0; i < pontos.length; i++) {
        var chave = pontos[i].chave;
        if (chaves.indexOf(chave) == -1) {
            chaves.push(chave);
        }
    }
    chaves.sort(function (a, b) {
        return a - b;
    });

    var series = [];
    for (var s = 0; s < idsSensores.length; s++) {
        var idSensor = idsSensores[s];
        var somas = {};

        for (var p = 0; p < pontos.length; p++) {
            var ponto = pontos[p];
            if (ponto.id == idSensor) {
                if (!somas[ponto.chave]) {
                    somas[ponto.chave] = { soma: 0, peso: 0 };
                }
                somas[ponto.chave].soma += ponto.valor * ponto.peso;
                somas[ponto.chave].peso += ponto.peso;
            }
        }

        var valores = [];
        for (var c = 0; c < chaves.length; c++) {
            var acumulado = somas[chaves[c]];
            if (acumulado) {
                valores.push(Math.round(acumulado.soma / acumulado.peso));
            } else {
                valores.push(null);
            }
        }

        series.push({
            idSensor: idSensor,
            valores: valores
        });
    }

    var rotulos = [];
    for (var r = 0; r < chaves.length; r++) {
        rotulos.push(rotular(chaves[r]));
    }

    return {
        rotulos: rotulos,
        series: series,
        descricao: descricao
    };
}

// Escolhe o agrupamento do gráfico do dia para ter no máximo ~60 pontos
function agruparDia(seriesPorSensor, idsSensores) {
    var menorMinuto = null;
    var maiorMinuto = null;

    for (var i = 0; i < idsSensores.length; i++) {
        var lista = seriesPorSensor[idsSensores[i]] || [];
        for (var j = 0; j < lista.length; j++) {
            var min = minutoDoDia(lista[j].minuto);
            if (menorMinuto == null || min < menorMinuto) {
                menorMinuto = min;
            }
            if (maiorMinuto == null || min > maiorMinuto) {
                maiorMinuto = min;
            }
        }
    }

    var passo = 1;
    if (menorMinuto != null && maiorMinuto != null) {
        var intervalo = maiorMinuto - menorMinuto;
        var opcoes = [1, 2, 5, 10, 15, 30, 60];
        passo = 60;
        for (var o = 0; o < opcoes.length; o++) {
            if (intervalo / opcoes[o] <= 60) {
                passo = opcoes[o];
                break;
            }
        }
    }

    var pontos = [];
    for (var s = 0; s < idsSensores.length; s++) {
        var id = idsSensores[s];
        var serieSensor = seriesPorSensor[id] || [];
        for (var k = 0; k < serieSensor.length; k++) {
            var ponto = serieSensor[k];
            var minutoAgrupado = Math.floor(minutoDoDia(ponto.minuto) / passo) * passo;
            pontos.push({
                id: id,
                chave: minutoAgrupado,
                valor: ponto.media,
                peso: ponto.quantidade
            });
        }
    }

    var descricao = passo == 1
        ? "média por minuto"
        : "média a cada " + passo + " minutos";

    return montarGrafico(pontos, idsSensores, function (minuto) {
        var horas = Math.floor(minuto / 60);
        var resto = minuto % 60;
        return doisDigitos(horas) + ":" + doisDigitos(resto);
    }, descricao);
}

// Agrupa as leituras recentes para o gráfico em tempo real
function agruparTempoReal(leituras, idsSensores) {
    var passo = regras.PASSO_TEMPO_REAL_SEG;
    var pontos = [];

    for (var i = 0; i < leituras.length; i++) {
        var leitura = leituras[i];
        var chave = Math.floor(paraSegundos(leitura.dataHora) / passo) * passo;
        pontos.push({
            id: leitura.fkSensor,
            chave: chave,
            valor: leitura.valor,
            peso: 1
        });
    }

    var descricao = "tempo real: janela de " + regras.JANELA_TEMPO_REAL_MIN +
        " min, um ponto a cada " + passo + " segundos";

    return montarGrafico(pontos, idsSensores, function (segundos) {
        return paraTexto(segundos).slice(11, 19);
    }, descricao);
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
