// Lógica da tela de Visão Geral das estufas

var data_hoje = "";

// Monta a descrição visual (classe CSS, rótulo, detalhe e horário) de cada problema
function descreverProblema(problema) {
    var quando = "-";
    if (problema.ultimaLeitura) {
        quando = problema.ultimaLeitura.slice(11, 16);
        if (!problema.ultimaLeitura.startsWith(data_hoje)) {
            quando = formatarData(problema.ultimaLeitura) + " " + quando;
        }
    }

    if (problema.tipo == "semdados") {
        if (!problema.ultimaLeitura) {
            return {
                classe: "semdados",
                rotulo: "Sem dados",
                detalhe: "Este sensor nunca enviou leituras",
                quando: quando
            };
        }
        return {
            classe: "semdados",
            rotulo: "Sem dados desde " + quando,
            detalhe: "O sensor parou de enviar leituras",
            quando: quando
        };
    }

    var alta = problema.tipo == "alto";
    var porcentagem = "";
    if (problema.limite != 0) {
        var diferenca = Math.abs(problema.valor - problema.limite);
        var pct = Math.round((diferenca / problema.limite) * 100);
        var direcao = alta ? "acima do máximo" : "abaixo do mínimo";
        porcentagem = " · " + pct + "% " + direcao;
    }

    return {
        classe: alta ? "alta" : "baixa",
        rotulo: alta ? "▲ Luz alta" : "▼ Luz baixa",
        detalhe: problema.valor + " µmol/m²/s" + porcentagem,
        quando: quando
    };
}

function nomeSensor(problema) {
    var zona = problema.zona ? " (" + problema.zona + ")" : "";
    return escapar(problema.sensor + zona);
}

// Preenche a tabela de estufas com problemas agora
function montarTabela(problemas) {
    var tbody = document.getElementById("linhas_tabela");

    if (problemas.length == 0) {
        tbody.innerHTML = "<tr><td colspan=\"8\">Nenhum sensor ativo com problema agora.</td></tr>";
        return;
    }

    var html = "";
    for (var i = 0; i < problemas.length; i++) {
        var problema = problemas[i];
        var classePrioridade = problema.prioridade == "Crítico" ? "critico" : "atencao";
        var texto = descreverProblema(problema);
        var fora = problema.tipo == "semdados" ? "sem dados" : formatarDuracao(problema.minutosForaHoje);

        html += "<tr>" +
            "<td><span class=\"ordem " + classePrioridade + "\">" + (i + 1) + "</span></td>" +
            "<td class=\"negrito\">" + escapar(problema.estufa) + "</td>" +
            "<td>" + nomeSensor(problema) + "</td>" +
            "<td>" +
                "<div class=\"situacao\">" +
                    "<span class=\"tag " + texto.classe + "\">" + texto.rotulo + "</span>" +
                    "<span class=\"detalhe\">" + texto.detalhe + "</span>" +
                "</div>" +
            "</td>" +
            "<td><span class=\"prioridade " + classePrioridade + "\">" + problema.prioridade + "</span></td>" +
            "<td class=\"negrito\">" + fora + "</td>" +
            "<td>" + texto.quando + "</td>" +
            "<td><button class=\"botao-ver\" onclick=\"irParaEstufa(" + problema.idEstufa + ")\">Ver estufa</button></td>" +
        "</tr>";
    }

    tbody.innerHTML = html;
}

// Atualiza os 3 cards de KPI no topo da tela
function atualizarIndicadores(dados) {
    var idsEstufasProblema = [];
    var parados = [];

    for (var i = 0; i < dados.problemas.length; i++) {
        var p = dados.problemas[i];
        if (idsEstufasProblema.indexOf(p.idEstufa) == -1) {
            idsEstufasProblema.push(p.idEstufa);
        }
        if (p.tipo == "semdados") {
            parados.push(p);
        }
    }

    var quantidadeEstufas = idsEstufasProblema.length;
    document.getElementById("kpi_atencao").innerHTML = quantidadeEstufas + " <small>de " + dados.totalEstufas + " estufas</small>";
    document.getElementById("contador_estufas").textContent = quantidadeEstufas + " de " + dados.totalEstufas + " estufas";

    document.getElementById("kpi_sensores").innerHTML = parados.length + " <small>de " + dados.totalSensores + " sensores</small>";

    var htmlSensores = "";
    for (var j = 0; j < parados.length; j++) {
        var parado = parados[j];
        htmlSensores += "<li><b>" + nomeSensor(parado) + "</b> · " + escapar(parado.estufa) + " · " + descreverProblema(parado).rotulo.toLowerCase() + "</li>";
    }
    document.getElementById("lista_sensores").innerHTML = htmlSensores;

    var kpiEstufaAlertas = document.getElementById("kpi_estufa_alertas");
    var kpiEstufaAlertasTotal = document.getElementById("kpi_estufa_alertas_total");
    var maior = dados.estufaComMaisAlertas;

    if (maior) {
        var textoAlerta = maior.total == 1 ? "alerta" : "alertas";
        var textoAtivo = maior.ativos == 1 ? "ativo" : "ativos";
        kpiEstufaAlertas.textContent = maior.nome;
        kpiEstufaAlertasTotal.innerHTML = "<b>" + maior.total + " " + textoAlerta + "</b> na semana · " + maior.ativos + " ainda " + textoAtivo;
    } else {
        kpiEstufaAlertas.textContent = "Nenhuma";
        kpiEstufaAlertasTotal.textContent = "Sem alertas nos últimos 7 dias";
    }

    var tendencia = document.getElementById("tendencia");
    var atual = dados.alertasSemana;
    var anterior = dados.alertasSemanaAnterior;

    if (anterior == 0) {
        var palavra = atual == 1 ? "alerta" : "alertas";
        tendencia.textContent = atual + " " + palavra + " de luz em 7 dias · sem base na semana anterior";
    } else {
        var variacao = Math.round(((atual - anterior) / anterior) * 100);
        if (variacao == 0) {
            tendencia.textContent = "Mesma quantidade de alertas de luz da semana passada";
        } else if (variacao > 0) {
            tendencia.textContent = "▲ " + variacao + "% a mais alertas de luz que na semana passada";
        } else {
            tendencia.textContent = "▼ " + Math.abs(variacao) + "% a menos alertas de luz que na semana passada";
        }
    }
}

// Monta os cards das estufas cadastradas em Configurações
function montarEstufas(estufas) {
    var lista = document.getElementById("lista_estufas");

    if (!estufas || estufas.length == 0) {
        lista.innerHTML = "<div class=\"estufas-vazio\">" +
            "<p>Nenhuma estufa cadastrada ainda. O primeiro passo é criar as estufas e os sensores.</p>" +
            "<a href=\"dashboardConfigs.html\" class=\"botao-ver\">Ir para Configurações</a>" +
            "</div>";
        return;
    }

    var html = "";
    for (var i = 0; i < estufas.length; i++) {
        var estufa = estufas[i];
        var classe = "normal";
        var situacao = "Dentro da faixa";

        if (estufa.sensoresAtivos == 0) {
            classe = "semdados";
            situacao = "Sem sensores ativos";
        } else if (estufa.alto > 0) {
            classe = "alta";
            situacao = estufa.alto + " sensor(es) com luz alta";
        } else if (estufa.baixo > 0) {
            classe = "baixa";
            situacao = estufa.baixo + " sensor(es) com luz baixa";
        } else if (estufa.semDados > 0) {
            classe = "semdados";
            situacao = estufa.semDados + " sensor(es) sem dados";
        }

        var media = estufa.media == null ? "-" : estufa.media;

        html += "<button class=\"estufa-mini " + classe + "\" onclick=\"irParaEstufa(" + estufa.id + ")\">" +
            "<span class=\"estufa-mini-nome\">" + escapar(estufa.nome) + "</span>" +
            "<span class=\"estufa-mini-valor\">" + media + " <small>PPFD médio</small></span>" +
            "<span class=\"estufa-mini-info\">Faixa " + estufa.ppfdMinimo + "–" + estufa.ppfdMaximo + " · " + escapar(nomeFase(estufa.fase)) + "</span>" +
            "<span class=\"estufa-mini-info\">" + estufa.sensoresAtivos + " de " + estufa.totalSensores + " sensores ativos</span>" +
            "<span class=\"estufa-mini-situacao\">" + situacao + "</span>" +
            "</button>";
    }

    lista.innerHTML = html;
}

// Consulta a API e atualiza todos os dados da tela
async function carregarDados() {
    try {
        var dados = await chamarApi("/visao-geral");
        data_hoje = dados.agora.slice(0, 10);
        atualizarIndicadores(dados);
        montarEstufas(dados.estufas);
        montarTabela(dados.problemas);
        mostrarAviso("");
    } catch (erro) {
        console.error(erro);
        mostrarAviso(erro.message + " Os valores na tela podem estar desatualizados.");
    }
}

function mostrarSensores() {
    var lista = document.getElementById("lista_sensores");
    var botao = document.getElementById("botao_sensores");

    if (lista.style.display == "block") {
        lista.style.display = "none";
        botao.innerHTML = "Ver quais sensores ▾";
    } else {
        lista.style.display = "block";
        botao.innerHTML = "Esconder sensores ▴";
    }
}

function irParaEstufa(id) {
    sessionStorage.ESTUFA_SELECIONADA = id;
    window.location.href = "dashboardSensores.html";
}

repetir(carregarDados, 15000);
