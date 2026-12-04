// Lógica da tela de Configurações de parâmetros por estufa e fase

var estufas = [];

// Valores sugeridos para cada fase de desenvolvimento
var PADROES = {
    enraizamento: { min: 100, max: 250, dli: 5.0 },
    brotamento: { min: 100, max: 250, dli: 5.0 },
    crescimento: { min: 150, max: 400, dli: 8.5 },
    floracao: { min: 200, max: 550, dli: 13.0 }
};

function buscarEstufaSelecionada() {
    var selectEstufa = document.getElementById("estufa");
    for (var i = 0; i < estufas.length; i++) {
        if (estufas[i].id == selectEstufa.value) {
            return estufas[i];
        }
    }
    return null;
}

function mostrarMensagem(texto, cor) {
    var caixaMensagem = document.getElementById("div");
    caixaMensagem.innerHTML = "<br><b style=\"color: " + cor + ";\">" + escapar(texto) + "</b>";
}

function limparMensagem() {
    document.getElementById("div").innerHTML = "";
}

// Preenche os campos com os valores padrão sugeridos da fase selecionada
function carregarPadrao() {
    var faseSelecionada = document.getElementById("fase").value;
    var padrao = PADROES[faseSelecionada];
    if (!padrao) {
        return;
    }

    document.getElementById("ppfdMin").value = padrao.min;
    document.getElementById("ppfdMax").value = padrao.max;
    document.getElementById("dliMeta").value = padrao.dli;
    limparMensagem();
}

// Ao trocar a fase, mostra o que já está salvo no banco para (estufa, fase), se existir
function aoTrocarFase() {
    var selecionada = buscarEstufaSelecionada();
    var faseSelecionada = document.getElementById("fase").value;
    var salvo = null;

    if (selecionada && selecionada.parametrosPorFase && selecionada.parametrosPorFase[faseSelecionada]) {
        salvo = selecionada.parametrosPorFase[faseSelecionada];
    }

    if (salvo != null) {
        document.getElementById("ppfdMin").value = salvo.ppfdMinimo;
        document.getElementById("ppfdMax").value = salvo.ppfdMaximo;
        document.getElementById("dliMeta").value = salvo.metaDLI;
        limparMensagem();
    } else {
        carregarPadrao();
    }
}

// Mostra nos inputs o que está salvo no banco para a estufa selecionada
function carregarEstufa() {
    var selecionada = buscarEstufaSelecionada();
    if (!selecionada) {
        return;
    }

    document.getElementById("fase").value = selecionada.parametro.fase;
    document.getElementById("ppfdMin").value = selecionada.parametro.ppfdMinimo;
    document.getElementById("ppfdMax").value = selecionada.parametro.ppfdMaximo;
    document.getElementById("dliMeta").value = selecionada.parametro.metaDLI;
    limparMensagem();
}

// Envia os novos limites e a fase ativa para a API salvar no banco
async function salvarParametros() {
    var campoMin = document.getElementById("ppfdMin");
    var campoMax = document.getElementById("ppfdMax");
    var campoDli = document.getElementById("dliMeta");
    var campoFase = document.getElementById("fase");
    var botaoSalvar = document.getElementById("btnSalvar");

    var min = Number(campoMin.value);
    var max = Number(campoMax.value);
    var dli = Number(campoDli.value);

    if (campoMin.value == "" || campoMax.value == "" || campoDli.value == "") {
        alert("Preencha todos os campos!");
        return;
    }
    if (max < 0 || min < 0 || dli < 0) {
        alert("Os valores não podem ser negativos!");
        return;
    }
    if (min >= max) {
        alert("O PPFD mínimo não pode ser maior ou igual ao PPFD máximo.");
        return;
    }

    var selecionada = buscarEstufaSelecionada();
    if (!selecionada) {
        return;
    }

    var dadosEnvio = {
        idUsuario: Number(sessionStorage.ID_USUARIO),
        ppfdMinimo: min,
        ppfdMaximo: max,
        metaDLI: dli,
        fase: campoFase.value
    };

    botaoSalvar.disabled = true;
    try {
        await chamarApi("/estufas/" + selecionada.id + "/parametros", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(dadosEnvio)
        });

        // Recarrega para mostrar exatamente o que ficou salvo no banco
        await recarregar(selecionada.id);
        mostrarMensagem("Parâmetros da " + selecionada.nome + " salvos!", "green");
    } catch (erro) {
        mostrarMensagem(erro.message, "#B42318");
    }
    botaoSalvar.disabled = false;
}

/* ---------- PASSO 1: estufas e sensores ---------- */

var ehAdmin = sessionStorage.ADMIN == "true";

function mostrarMensagemEstufa(texto, cor) {
    var caixa = document.getElementById("mensagemEstufa");
    if (texto == "") {
        caixa.innerHTML = "";
    } else {
        caixa.innerHTML = "<b style=\"color: " + cor + ";\">" + escapar(texto) + "</b>";
    }
}

// Gera o nome "Sensor 01", "Sensor 02"... conforme a quantidade de sensores da estufa
function nomeSensorPadrao(numero) {
    if (numero < 10) {
        return "Sensor 0" + numero;
    }
    return "Sensor " + numero;
}

// Envia um POST/PUT com o id do usuário (a API confere se é administrador)
function enviarDados(caminho, metodo, dados) {
    dados.idUsuario = Number(sessionStorage.ID_USUARIO);
    return chamarApi(caminho, {
        method: metodo,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dados)
    });
}

// Monta a lista de estufas com os sensores de cada uma
function montarListaEstufas() {
    var lista = document.getElementById("listaEstufas");

    if (estufas.length == 0) {
        lista.innerHTML = "<p class=\"lista-vazia\">Nenhuma estufa cadastrada ainda. Crie a primeira acima.</p>";
        return;
    }

    var html = "";
    for (var i = 0; i < estufas.length; i++) {
        var estufa = estufas[i];
        var sensores = estufa.sensores || [];

        var ativos = 0;
        for (var a = 0; a < sensores.length; a++) {
            if (sensores[a].ativo) {
                ativos++;
            }
        }

        html += "<div class=\"cartao-estufa\">";
        html += "<div class=\"cartao-estufa-topo\">";
        html += "<strong>" + escapar(estufa.nome) + "</strong>";
        html += "<span>" + escapar(nomeFase(estufa.parametro.fase)) + " · " + ativos + " de " + sensores.length + " sensores ativos</span>";
        html += "</div>";

        if (sensores.length == 0) {
            html += "<p class=\"lista-vazia\">Sem sensores. Adicione abaixo.</p>";
        } else {
            html += "<ul class=\"lista-sensores\">";
            for (var j = 0; j < sensores.length; j++) {
                var sensor = sensores[j];
                var classeStatus = sensor.ativo ? "status-ativo" : "status-inativo";
                var textoStatus = sensor.ativo ? "Ativo" : "Inativo";
                var novoStatus = sensor.ativo ? "inativo" : "ativo";
                var textoBotao = sensor.ativo ? "Desativar" : "Ativar";

                html += "<li>";
                html += "<span class=\"sensor-nome\">" + escapar(sensor.nome) + " <small>#" + sensor.id + "</small></span>";
                html += "<span class=\"status-sensor " + classeStatus + "\">" + textoStatus + "</span>";
                if (ehAdmin) {
                    html += "<button class=\"btn-link\" onclick=\"alterarStatusSensor(" + sensor.id + ", '" + novoStatus + "')\">" + textoBotao + "</button>";
                }
                html += "</li>";
            }
            html += "</ul>";
        }

        if (ehAdmin) {
            html += "<div class=\"adicionar-sensor\">";
            html += "<input type=\"text\" id=\"novoSensor" + estufa.id + "\" maxlength=\"45\" placeholder=\"" + nomeSensorPadrao(sensores.length + 1) + "\" />";
            html += "<button class=\"btn-secundario\" onclick=\"adicionarSensor(" + estufa.id + ")\">+ Sensor</button>";
            html += "</div>";
        }

        html += "</div>";
    }

    lista.innerHTML = html;
}

// Cria a estufa com os limites padrão da fase escolhida e os sensores pedidos
async function criarEstufa() {
    var nome = document.getElementById("nomeNovaEstufa").value.trim();
    var sombreamento = document.getElementById("sombreamentoNovaEstufa").value;
    var fase = document.getElementById("faseNovaEstufa").value;
    var quantidade = Number(document.getElementById("qtdSensoresNovaEstufa").value);
    var botao = document.getElementById("btnCriarEstufa");

    if (nome == "") {
        alert("Informe o nome da estufa!");
        return;
    }
    if (sombreamento != "" && (Number(sombreamento) < 0 || Number(sombreamento) > 100)) {
        alert("O sombreamento deve ser entre 0 e 100%.");
        return;
    }
    if (!Number.isInteger(quantidade) || quantidade < 0 || quantidade > 20) {
        alert("A quantidade de sensores deve ser entre 0 e 20.");
        return;
    }

    var padrao = PADROES[fase];

    botao.disabled = true;
    try {
        var resposta = await enviarDados("/estufas", "POST", {
            nome: nome,
            sombreamento: sombreamento,
            fase: fase,
            ppfdMinimo: padrao.min,
            ppfdMaximo: padrao.max,
            metaDLI: padrao.dli
        });

        for (var i = 1; i <= quantidade; i++) {
            await enviarDados("/estufas/" + resposta.idEstufa + "/sensores", "POST", {
                nome: nomeSensorPadrao(i)
            });
        }

        document.getElementById("nomeNovaEstufa").value = "";
        document.getElementById("sombreamentoNovaEstufa").value = "";
        await recarregar(resposta.idEstufa);
        mostrarMensagemEstufa(nome + " criada com " + quantidade + " sensor(es)!", "green");
    } catch (erro) {
        mostrarMensagemEstufa(erro.message, "#B42318");
    }
    botao.disabled = false;
}

async function adicionarSensor(idEstufa) {
    var campo = document.getElementById("novoSensor" + idEstufa);
    var nome = campo.value.trim();
    if (nome == "") {
        nome = campo.placeholder;
    }

    try {
        await enviarDados("/estufas/" + idEstufa + "/sensores", "POST", { nome: nome });
        await recarregar(idEstufa);
        mostrarMensagemEstufa(nome + " adicionado!", "green");
    } catch (erro) {
        mostrarMensagemEstufa(erro.message, "#B42318");
    }
}

async function alterarStatusSensor(idSensor, novoStatus) {
    try {
        await enviarDados("/sensores/" + idSensor + "/status", "PUT", { status: novoStatus });
        await recarregar(document.getElementById("estufa").value);
        mostrarMensagemEstufa("", "");
    } catch (erro) {
        mostrarMensagemEstufa(erro.message, "#B42318");
    }
}

/* ---------- carregamento da página ---------- */

// Liga ou desliga os campos do passo 2 (parâmetros)
function travarParametros(travar) {
    document.getElementById("estufa").disabled = travar;
    document.getElementById("fase").disabled = travar;
    document.getElementById("ppfdMin").disabled = travar;
    document.getElementById("ppfdMax").disabled = travar;
    document.getElementById("dliMeta").disabled = travar;
    document.getElementById("btnRestaurar").disabled = travar;
    document.getElementById("btnSalvar").disabled = travar;
}

// Busca as estufas no banco e atualiza as duas colunas. idSelecionar = estufa que fica escolhida no passo 2
async function recarregar(idSelecionar) {
    estufas = await chamarApi("/estufas");
    montarListaEstufas();

    var selectEstufa = document.getElementById("estufa");

    if (estufas.length == 0) {
        selectEstufa.innerHTML = "<option value=\"\">Crie uma estufa no passo 1</option>";
        document.getElementById("ppfdMin").value = "";
        document.getElementById("ppfdMax").value = "";
        document.getElementById("dliMeta").value = "";
        travarParametros(true);
        return;
    }

    var htmlEstufas = "";
    for (var i = 0; i < estufas.length; i++) {
        htmlEstufas += "<option value=\"" + estufas[i].id + "\">" + escapar(estufas[i].nome) + "</option>";
    }
    selectEstufa.innerHTML = htmlEstufas;

    if (idSelecionar) {
        selectEstufa.value = idSelecionar;
    }
    if (selectEstufa.value == "") {
        selectEstufa.value = estufas[0].id;
    }

    if (estufas[0].fases && estufas[0].fases.length > 0) {
        var htmlFases = "";
        for (var j = 0; j < estufas[0].fases.length; j++) {
            var nome = estufas[0].fases[j];
            htmlFases += "<option value=\"" + escapar(nome) + "\">" + escapar(nomeFase(nome)) + "</option>";
        }
        document.getElementById("fase").innerHTML = htmlFases;
    }

    carregarEstufa();
    travarParametros(!ehAdmin);
    selectEstufa.disabled = false;
}

// Desabilita os cadastros quando o usuário logado não é administrador
function bloquearParaNaoAdmin() {
    document.getElementById("nomeNovaEstufa").disabled = true;
    document.getElementById("sombreamentoNovaEstufa").disabled = true;
    document.getElementById("faseNovaEstufa").disabled = true;
    document.getElementById("qtdSensoresNovaEstufa").disabled = true;
    mostrarAviso("Somente o administrador pode alterar as configurações. Se você acabou de ser definido como administrador, saia e entre de novo.");
}

// Carrega as estufas e fases do banco ao abrir a página
async function iniciar() {
    if (ehAdmin) {
        document.getElementById("btnCriarEstufa").disabled = false;
    } else {
        bloquearParaNaoAdmin();
    }

    try {
        await recarregar(null);
    } catch (erro) {
        mostrarAviso(erro.message);
    }
}

iniciar();
