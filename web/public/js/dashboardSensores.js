// Lógica da tela de Estufas e Sensores (KPIs, DLI, desvios e gráfico PPFD)

var INTERVALO_ATUALIZACAO = 2000; // A página consulta o banco a cada 2 segundos
var CORES = ["#C29221", "#526B43", "#8B6CAA", "#2A8C8C", "#B5652F", "#7A5C45", "#C2558F", "#5F6B7A"];

var estufas = [];      // Lista de estufas e sensores da empresa
var dados = null;      // Resposta da API para a estufa escolhida
var numero_pedido = 0; // Descarta respostas antigas quando o filtro muda
var grafico = null;    // Instância do Chart.js

function textoSensores(quantidade) {
    if (quantidade == 1) {
        return "1 sensor";
    }
    return quantidade + " sensores";
}

function nomeComZona(sensor) {
    if (sensor.zona) {
        return sensor.nome + " (" + sensor.zona + ")";
    }
    return sensor.nome;
}

function formatarHoraInteira(minutos) {
    var horas = Math.floor(minutos / 60);
    if (horas < 10) {
        return "0" + horas + ":00";
    }
    return horas + ":00";
}

function buscarEstufaPorId(id) {
    for (var i = 0; i < estufas.length; i++) {
        if (estufas[i].id == id) {
            return estufas[i];
        }
    }
    return null;
}

// Retorna os sensores que passam pelos filtros de sensor e zona
function sensoresFiltrados() {
    var filtroSensor = document.getElementById("filtro_sensor").value;
    var filtroZona = document.getElementById("filtro_zona").value;
    var lista = [];

    for (var i = 0; i < dados.sensores.length; i++) {
        var s = dados.sensores[i];
        var bateSensor = filtroSensor == "todos" || filtroSensor == s.id;
        var bateZona = filtroZona == "todas" || filtroZona == s.zona;
        if (bateSensor && bateZona) {
            lista.push(s);
        }
    }

    return lista;
}

// Recria as opções de um select sem perder o que estava escolhido
function preencherSelect(select, opcoes) {
    var escolhido = select.value;
    var html = "";
    for (var i = 0; i < opcoes.length; i++) {
        html += "<option value=\"" + escapar(opcoes[i].valor) + "\">" + escapar(opcoes[i].texto) + "</option>";
    }

    if (select.getAttribute("data-html") != html) {
        select.setAttribute("data-html", html);
        select.innerHTML = html;

        for (var j = 0; j < opcoes.length; j++) {
            if (opcoes[j].valor == escolhido) {
                select.value = escolhido;
                break;
            }
        }
    }
}

function preencherFiltros() {
    var selectEstufa = document.getElementById("filtro_estufa");
    var estufa = buscarEstufaPorId(selectEstufa.value);
    if (!estufa) {
        return;
    }

    var opcoesSensor = [{ valor: "todos", texto: "Todos os sensores" }];
    var zonas = [];

    for (var i = 0; i < estufa.sensores.length; i++) {
        var sensor = estufa.sensores[i];
        var rotuloSensor = sensor.ativo ? sensor.nome : sensor.nome + " (inativo)";
        opcoesSensor.push({ valor: sensor.id, texto: rotuloSensor });

        if (sensor.zona && zonas.indexOf(sensor.zona) == -1) {
            zonas.push(sensor.zona);
        }
    }

    var opcoesZona = [{ valor: "todas", texto: "Todas as zonas" }];
    for (var z = 0; z < zonas.length; z++) {
        opcoesZona.push({ valor: zonas[z], texto: zonas[z] });
    }

    preencherSelect(document.getElementById("filtro_sensor"), opcoesSensor);
    preencherSelect(document.getElementById("filtro_zona"), opcoesZona);
    document.getElementById("rotulo_zona").style.display = zonas.length > 0 ? "flex" : "none";
}

async function carregarEstufas() {
    estufas = await chamarApi("/estufas");

    var opcoes = [];
    for (var i = 0; i < estufas.length; i++) {
        opcoes.push({ valor: estufas[i].id, texto: estufas[i].nome });
    }
    preencherSelect(document.getElementById("filtro_estufa"), opcoes);
}

async function carregarDados() {
    numero_pedido++;
    var pedido = numero_pedido;

    try {
        // Busca a lista toda vez: sensores novos no banco aparecem sozinhos
        await carregarEstufas();

        if (estufas.length == 0) {
            mostrarAviso("Nenhuma estufa cadastrada. Crie as estufas e os sensores na tela de Configurações.");
            return;
        }

        var selectEstufa = document.getElementById("filtro_estufa");
        if (sessionStorage.ESTUFA_SELECIONADA != undefined) {
            selectEstufa.value = sessionStorage.ESTUFA_SELECIONADA;
            if (selectEstufa.selectedIndex == -1) {
                selectEstufa.selectedIndex = 0;
            }
            sessionStorage.removeItem("ESTUFA_SELECIONADA");
        }
        preencherFiltros();

        var visao = document.getElementById("filtro_visao").value;
        var resposta = await chamarApi("/estufas/" + selectEstufa.value + "?visao=" + visao);
        if (pedido != numero_pedido) {
            return;
        }

        dados = resposta;
        atualizarDashboard();
    } catch (erro) {
        console.error(erro);
        if (pedido == numero_pedido) {
            mostrarAviso(erro.message + " Os valores na tela podem estar desatualizados.");
        }
    }
}

function trocarEstufa() {
    document.getElementById("filtro_sensor").value = "todos";
    document.getElementById("filtro_zona").value = "todas";
    carregarDados();
}

function atualizarCabecalho() {
    var p = dados.parametro;
    var estufaAtual = buscarEstufaPorId(document.getElementById("filtro_estufa").value);

    document.getElementById("titulo_estufa").textContent = estufaAtual ? estufaAtual.nome : dados.estufa.nome;
    document.getElementById("etiqueta_fase").textContent = "Fase da planta: " + nomeFase(p.fase);
    document.getElementById("etiqueta_faixa").textContent = "Faixa ideal: " + p.ppfdMinimo + " a " + p.ppfdMaximo + " µmol/m²/s (PPFD)";
    document.getElementById("subtitulo_problemas").textContent =
        nomeFase(p.fase) + " · PPFD mín. " + p.ppfdMinimo + " · máx. " + p.ppfdMaximo + " · meta de DLI " + formatarDecimal(p.metaDLI);

    if (dados.data == dados.hoje) {
        mostrarAviso("");
    } else {
        mostrarAviso("Ainda não há leituras hoje. Exibindo o último dia com dados: " + formatarData(dados.data) + ".");
    }
}

// Atualiza o card de desvio de luminosidade e a barra de linha do tempo
function atualizarDesvio(sensores) {
    var total = 0;
    var marcadores = [];

    // A barra vai de 06:00 a 18:00 e cresce se houver desvios fora desse horário
    var inicioBarra = 6 * 60;
    var fimBarra = 18 * 60;

    for (var i = 0; i < sensores.length; i++) {
        if (!sensores[i].ativo) {
            continue;
        }
        for (var j = 0; j < sensores[i].desvios.length; j++) {
            var desvio = sensores[i].desvios[j];
            total += desvio.duracao;
            marcadores.push({ sensor: sensores[i], desvio: desvio });

            var horaInicio = Math.floor(desvio.inicioMinuto / 60) * 60;
            var horaFim = Math.ceil((desvio.inicioMinuto + desvio.duracao) / 60) * 60;
            if (horaInicio < inicioBarra) {
                inicioBarra = horaInicio;
            }
            if (horaFim > fimBarra) {
                fimBarra = horaFim;
            }
        }
    }

    var tamanho = fimBarra - inicioBarra;
    var htmlBarra = "";
    for (var m = 0; m < marcadores.length; m++) {
        var item = marcadores[m];
        var esquerda = ((item.desvio.inicioMinuto - inicioBarra) / tamanho) * 100;
        var largura = Math.max((item.desvio.duracao / tamanho) * 100, 1.5);
        largura = Math.min(largura, 100 - esquerda);

        var titulo = escapar(nomeComZona(item.sensor)) + ": às " + item.desvio.inicio + ", " + formatarDuracao(item.desvio.duracao);
        htmlBarra += "<span class=\"marcador " + item.desvio.tipo + "\" style=\"left: " + esquerda + "%; width: " + largura + "%\" title=\"" + titulo + "\"></span>";
    }
    document.getElementById("barra_tempo").innerHTML = htmlBarra;

    var meioBarra = (inicioBarra + fimBarra) / 2;
    meioBarra = meioBarra - (meioBarra % 60);
    document.getElementById("linha_tempo").innerHTML =
        "<span>" + formatarHoraInteira(inicioBarra) + "</span>" +
        "<span>" + formatarHoraInteira(meioBarra) + "</span>" +
        "<span>" + formatarHoraInteira(fimBarra) + "</span>";

    var kpiDesvio = document.getElementById("kpi_desvio");
    kpiDesvio.innerHTML = formatarDuracao(total) + " <small>fora da faixa</small>";
    kpiDesvio.style.color = total == 0 ? "#315B2E" : "#B42318";
}

// Atualiza o card de sensores em alerta e o painel lateral "Situação dos sensores"
function atualizarSensores(sensores) {
    var ativos = [];
    var problemas = [];
    var textos = { alto: "luz alta", baixo: "luz baixa", semdados: "sem dados" };

    for (var i = 0; i < sensores.length; i++) {
        if (sensores[i].ativo) {
            ativos.push(sensores[i]);
            if (sensores[i].situacao != "normal") {
                problemas.push(sensores[i]);
            }
        }
    }

    var kpiSensores = document.getElementById("kpi_sensores");
    var rotuloSensores = document.getElementById("rotulo_sensores");
    var resumoSensores = document.getElementById("kpi_sensores_resumo");
    var statusBolinha = document.getElementById("status_bolinha");
    var statusTexto = document.getElementById("status_texto");

    kpiSensores.innerHTML = problemas.length + " <small>de " + textoSensores(ativos.length) + "</small>";
    rotuloSensores.textContent = dados.data == dados.hoje
        ? "Sensores em alerta"
        : "Sensores em alerta em " + formatarData(dados.data);

    if (ativos.length == 0) {
        kpiSensores.style.color = "#6B7264";
        resumoSensores.textContent = "Nenhum sensor ativo nesta seleção.";
        statusBolinha.className = "bolinha neutra";
        statusTexto.textContent = "Sem monitoramento";
    } else if (problemas.length == 0) {
        kpiSensores.style.color = "#1F2A1B";
        resumoSensores.textContent = "Todos os sensores dentro da faixa.";
        statusBolinha.className = "bolinha";
        statusTexto.textContent = "Sensores operando normalmente";
    } else {
        var listaResumo = "";
        for (var p = 0; p < problemas.length; p++) {
            if (p > 0) {
                listaResumo += " · ";
            }
            listaResumo += nomeComZona(problemas[p]) + ": " + textos[problemas[p].situacao];
        }
        kpiSensores.style.color = "#B42318";
        resumoSensores.textContent = listaResumo;
        statusBolinha.className = "bolinha alerta";
        statusTexto.textContent = "Atenção à luminosidade";
    }

    var listaProblemas = document.getElementById("lista_problemas");
    if (sensores.length == 0) {
        listaProblemas.innerHTML = "<div class=\"sem-problemas\"><strong>Nenhum sensor nesta seleção</strong></div>";
        return;
    }

    var estados = {
        normal: "OK",
        alto: "▲ Luz alta",
        baixo: "▼ Luz baixa",
        semdados: "Sem dados",
        inativo: "Inativo"
    };

    var htmlLista = "";
    for (var s = 0; s < sensores.length; s++) {
        var sensor = sensores[s];
        var leitura = sensor.ultimaLeitura;
        var detalhe = sensor.zona || "";
        var valor = "";

        if (leitura) {
            var quando = leitura.dataHora.slice(11, 19);
            if (!leitura.dataHora.startsWith(dados.hoje)) {
                quando = formatarData(leitura.dataHora) + " " + quando;
            }
            if (detalhe != "") {
                detalhe += " · ";
            }
            detalhe += "última leitura " + quando;
        }

        // Valor antigo não é mostrado como se fosse atual
        if (sensor.situacao != "semdados" && leitura) {
            valor = leitura.valor + " <small>µmol/m²/s</small>";
        }

        htmlLista += "<div class=\"sensor-linha " + sensor.situacao + "\">" +
            "<div class=\"sensor-nome\">" + escapar(sensor.nome) + "<small>" + escapar(detalhe) + "</small></div>" +
            "<div class=\"sensor-valor " + sensor.situacao + "\">" + valor + "<span class=\"sensor-estado\">" + estados[sensor.situacao] + "</span></div>" +
        "</div>";
    }

    listaProblemas.innerHTML = htmlLista;
}

function montarLinhaDLI(nome, dli) {
    var meta = dados.parametro.metaDLI;
    var largura = 0;
    var classe = "semdados";
    var texto = "sem dados";

    if (dli != null) {
        // A barra cheia representa 150% da meta
        largura = meta > 0 ? Math.min((dli / (meta * 1.5)) * 100, 100) : 100;
        classe = dli < meta ? "abaixo" : "atingida";
        texto = formatarDecimal(dli) + " · " + (dli < meta ? "Abaixo da meta" : "Meta atingida");
    }

    return "<div class=\"dli-regiao\">" +
        "<div class=\"dli-info\">" +
            "<span>" + escapar(nome) + "</span>" +
            "<strong class=\"" + classe + "\">" + texto + "</strong>" +
        "</div>" +
        "<div class=\"dli-barra\">" +
            "<div class=\"dli-preenchimento " + classe + "\" style=\"width: " + largura + "%\"></div>" +
        "</div>" +
    "</div>";
}

function atualizarDLI(sensores) {
    var ativos = [];
    var todosTemZona = true;

    for (var i = 0; i < sensores.length; i++) {
        if (sensores[i].ativo) {
            ativos.push(sensores[i]);
            if (!sensores[i].zona) {
                todosTemZona = false;
            }
        }
    }

    var temZonas = ativos.length > 0 && todosTemZona;
    var filtroSensor = document.getElementById("filtro_sensor").value;
    var filtroZona = document.getElementById("filtro_zona").value;
    var porZona = temZonas && filtroSensor == "todos" && filtroZona == "todas";

    document.getElementById("detalhe_dli").textContent =
        "Meta mínima: " + formatarDecimal(dados.parametro.metaDLI) + " mol/m²/dia · estimativa para 12 h de luz";
    document.getElementById("titulo_dli").textContent = porZona ? "DLI por região" : "DLI por sensor";

    var linhas = "";
    if (porZona) {
        var zonas = [];
        for (var a = 0; a < ativos.length; a++) {
            if (zonas.indexOf(ativos[a].zona) == -1) {
                zonas.push(ativos[a].zona);
            }
        }

        for (var z = 0; z < zonas.length; z++) {
            var soma = 0;
            var contagem = 0;
            for (var k = 0; k < ativos.length; k++) {
                if (ativos[k].zona == zonas[z] && ativos[k].dli != null) {
                    soma += ativos[k].dli;
                    contagem++;
                }
            }
            var media = contagem == 0 ? null : soma / contagem;
            linhas += montarLinhaDLI(zonas[z], media);
        }
    } else {
        for (var j = 0; j < ativos.length; j++) {
            linhas += montarLinhaDLI(ativos[j].nome, ativos[j].dli);
        }
    }

    document.getElementById("lista_dli").innerHTML = linhas || "<span class=\"indicador-detalhe\">Nenhum sensor ativo.</span>";
}

// Plugin do Chart.js: pinta o fundo do gráfico (abaixo = azul, ideal = verde, acima = vermelho)
var faixa_ppfd = {
    id: "faixa_ppfd",
    beforeDraw: function (chart) {
        if (!dados) {
            return;
        }
        var ctx = chart.ctx;
        var area = chart.chartArea;

        function limitar(y) {
            return Math.min(Math.max(y, area.top), area.bottom);
        }

        var pixelMinimo = limitar(chart.scales.y.getPixelForValue(dados.parametro.ppfdMinimo));
        var pixelMaximo = limitar(chart.scales.y.getPixelForValue(dados.parametro.ppfdMaximo));

        ctx.save();
        ctx.fillStyle = "rgba(65, 110, 190, 0.12)";
        ctx.fillRect(area.left, pixelMinimo, area.width, area.bottom - pixelMinimo);
        ctx.fillStyle = "rgba(100, 160, 85, 0.16)";
        ctx.fillRect(area.left, pixelMaximo, area.width, pixelMinimo - pixelMaximo);
        ctx.fillStyle = "rgba(220, 70, 70, 0.11)";
        ctx.fillRect(area.left, area.top, area.width, pixelMaximo - area.top);
        ctx.restore();
    }
};

// Plugin do Chart.js: escreve o valor atual no fim de cada linha
var valor_atual = {
    id: "valor_atual",
    afterDatasetsDraw: function (chart) {
        var estilos = {
            normal: { texto: "OK", cor: "#47763B" },
            alto: { texto: "Alto", cor: "#B42318" },
            baixo: { texto: "Baixo", cor: "#2F5FAE" }
        };
        var etiquetas = [];
        var datasets = chart.data.datasets;

        for (var i = 0; i < datasets.length; i++) {
            var linha = datasets[i];
            var sensor = linha.sensor;
            if (!sensor || !estilos[sensor.situacao]) {
                continue;
            }
            var posicao = linha.data.length - 1;
            while (posicao >= 0 && linha.data[posicao] == null) {
                posicao--;
            }
            if (posicao >= 0) {
                etiquetas.push({
                    y: chart.getDatasetMeta(i).data[posicao].y,
                    texto: sensor.ultimaLeitura.valor + " " + estilos[sensor.situacao].texto,
                    cor: estilos[sensor.situacao].cor
                });
            }
        }

        // Afasta etiquetas que ficariam uma em cima da outra
        etiquetas.sort(function (a, b) {
            return a.y - b.y;
        });
        for (var j = 1; j < etiquetas.length; j++) {
            if (etiquetas[j].y < etiquetas[j - 1].y + 22) {
                etiquetas[j].y = etiquetas[j - 1].y + 22;
            }
        }

        var ctx = chart.ctx;
        var x = chart.chartArea.right + 8;
        ctx.save();
        ctx.font = "bold 12px Inter, sans-serif";
        ctx.textBaseline = "middle";
        for (var k = 0; k < etiquetas.length; k++) {
            ctx.fillStyle = etiquetas[k].cor;
            ctx.fillRect(x, etiquetas[k].y - 10, ctx.measureText(etiquetas[k].texto).width + 12, 20);
            ctx.fillStyle = "white";
            ctx.fillText(etiquetas[k].texto, x + 6, etiquetas[k].y);
        }
        ctx.restore();
    }
};

function criarGrafico() {
    var canvas = document.getElementById("grafico_ppfd");
    grafico = new Chart(canvas, {
        type: "line",
        data: { labels: [], datasets: [] },
        plugins: [faixa_ppfd, valor_atual],
        options: {
            maintainAspectRatio: false,
            animation: false,
            layout: { padding: { right: 80 } },
            interaction: { intersect: false, mode: "index" },
            plugins: {
                legend: { display: false },
                tooltip: {
                    filter: function (context) {
                        return !context.dataset.limite;
                    },
                    callbacks: {
                        label: function (context) {
                            var valor = context.parsed.y;
                            var nome = context.dataset.label;
                            var minimo = dados.parametro.ppfdMinimo;
                            var maximo = dados.parametro.ppfdMaximo;

                            if (valor == null) {
                                return nome + ": sem leitura";
                            } else if (valor > maximo) {
                                return nome + ": " + valor + " PPFD (" + (valor - maximo) + " acima do limite)";
                            } else if (valor < minimo) {
                                return nome + ": " + valor + " PPFD (" + (minimo - valor) + " abaixo do limite)";
                            }
                            return nome + ": " + valor + " PPFD (dentro da faixa)";
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: "#6B7264", font: { size: 12 }, maxTicksLimit: 12 }
                },
                y: {
                    min: 0,
                    ticks: { color: "#6B7264", font: { size: 12 } },
                    grid: { color: "rgba(120, 120, 100, 0.12)" }
                }
            }
        }
    });
}

function atualizarGrafico(sensores) {
    var p = dados.parametro;
    var rotulos = dados.grafico.rotulos;
    var linhas = [];
    var legenda = "";
    var temLeitura = false;

    for (var i = 0; i < sensores.length; i++) {
        // A cor depende da posição do sensor na estufa, e não do filtro
        var indiceOriginal = dados.sensores.indexOf(sensores[i]);
        var cor = CORES[indiceOriginal % CORES.length];

        var valoresSerie = [];
        for (var s = 0; s < dados.grafico.series.length; s++) {
            if (dados.grafico.series[s].idSensor == sensores[i].id) {
                valoresSerie = dados.grafico.series[s].valores;
                break;
            }
        }

        for (var v = 0; v < valoresSerie.length; v++) {
            if (valoresSerie[v] != null) {
                temLeitura = true;
                break;
            }
        }

        linhas.push({
            label: nomeComZona(sensores[i]),
            sensor: sensores[i],
            data: valoresSerie,
            borderColor: cor,
            backgroundColor: cor,
            borderWidth: 2.5,
            pointRadius: 3,
            tension: 0.25,
            spanGaps: true
        });
        legenda += "<span><i class=\"linha\" style=\"background-color: " + cor + "\"></i>" + escapar(nomeComZona(sensores[i])) + "</span>";
    }

    var limites = [
        { nome: "Limite máximo", valor: p.ppfdMaximo, cor: "#D94B43" },
        { nome: "Limite mínimo", valor: p.ppfdMinimo, cor: "#4D7DC4" }
    ];

    for (var l = 0; l < limites.length; l++) {
        var pontosLimite = [];
        for (var r = 0; r < rotulos.length; r++) {
            pontosLimite.push(limites[l].valor);
        }
        linhas.push({
            label: limites[l].nome,
            data: pontosLimite,
            borderColor: limites[l].cor,
            borderDash: [6, 4],
            borderWidth: 1.5,
            pointRadius: 0,
            limite: true
        });
    }

    legenda += "<span><i class=\"linha-limite maximo\"></i>Limite máximo</span>";
    legenda += "<span><i class=\"linha-limite minimo\"></i>Limite mínimo</span>";
    document.getElementById("legenda_grafico").innerHTML = legenda;

    var subtitulo = document.getElementById("subtitulo_grafico");
    if (temLeitura) {
        subtitulo.textContent = formatarData(dados.data) + " · " + textoSensores(sensores.length) + " · " + dados.grafico.descricao;
    } else {
        subtitulo.textContent = "Nenhuma leitura para esta seleção.";
    }

    grafico.data.labels = rotulos;
    grafico.data.datasets = linhas;
    grafico.options.scales.y.suggestedMax = Math.ceil((p.ppfdMaximo * 1.3) / 50) * 50;
    grafico.update();
}

function atualizarDashboard() {
    if (!dados) {
        return;
    }
    var sensores = sensoresFiltrados();

    atualizarCabecalho();
    atualizarDesvio(sensores);
    atualizarSensores(sensores);
    atualizarDLI(sensores);

    // Se a biblioteca do gráfico não carregar (sem internet), o restante continua funcionando
    if (typeof Chart == "undefined") {
        document.getElementById("subtitulo_grafico").textContent =
            "Não foi possível carregar a biblioteca do gráfico. Verifique a internet.";
        return;
    }
    if (grafico == null) {
        criarGrafico();
    }
    atualizarGrafico(sensores);
}

repetir(carregarDados, INTERVALO_ATUALIZACAO);
