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
        estufas = await chamarApi("/estufas");
        carregarEstufa();
        mostrarMensagem("Parâmetros da " + selecionada.nome + " salvos!", "green");
    } catch (erro) {
        mostrarMensagem(erro.message, "#B42318");
    }
    botaoSalvar.disabled = false;
}

// Desabilita os campos quando o usuário logado não é administrador
function bloquearParaNaoAdmin() {
    document.getElementById("fase").disabled = true;
    document.getElementById("ppfdMin").disabled = true;
    document.getElementById("ppfdMax").disabled = true;
    document.getElementById("dliMeta").disabled = true;
    document.getElementById("btnRestaurar").disabled = true;
    mostrarAviso("Somente o administrador pode alterar as configurações. Se você acabou de ser definido como administrador, saia e entre de novo.");
}

// Carrega as estufas e fases do banco ao abrir a página
async function iniciar() {
    try {
        estufas = await chamarApi("/estufas");
        if (estufas.length == 0) {
            mostrarAviso("Nenhuma estufa cadastrada para a sua empresa.");
            return;
        }

        var htmlEstufas = "";
        for (var i = 0; i < estufas.length; i++) {
            htmlEstufas += "<option value=\"" + estufas[i].id + "\">" + escapar(estufas[i].nome) + "</option>";
        }
        document.getElementById("estufa").innerHTML = htmlEstufas;

        if (estufas[0].fases && estufas[0].fases.length > 0) {
            var htmlFases = "";
            for (var j = 0; j < estufas[0].fases.length; j++) {
                var nome = estufas[0].fases[j];
                htmlFases += "<option value=\"" + escapar(nome) + "\">" + escapar(nomeFase(nome)) + "</option>";
            }
            document.getElementById("fase").innerHTML = htmlFases;
        }

        carregarEstufa();

        if (sessionStorage.ADMIN == "true") {
            document.getElementById("btnSalvar").disabled = false;
        } else {
            bloquearParaNaoAdmin();
        }
    } catch (erro) {
        mostrarAviso(erro.message);
    }
}

iniciar();
