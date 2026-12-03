// Funções usadas por todas as telas do dashboard

// Sem login não há como saber de qual empresa são os dados
if (!sessionStorage.ID_EMPRESA) {
    window.location.replace("../login.html");
}
var id_empresa = sessionStorage.ID_EMPRESA;

// Faz uma requisição para a API de monitoramento da empresa logada
async function chamarApi(caminho, opcoes) {
    var resposta;
    try {
        resposta = await fetch("/monitoramento/empresas/" + id_empresa + caminho, opcoes);
    } catch (erro) {
        throw new Error("Não foi possível falar com o servidor. Ele está rodando?");
    }

    var corpo = {};
    try {
        corpo = await resposta.json();
    } catch (erroJson) {
        corpo = {};
    }

    if (!resposta.ok) {
        var mensagem = corpo.mensagem ? corpo.mensagem : "Erro " + resposta.status + " na API.";
        throw new Error(mensagem);
    }

    return corpo;
}

// Executa a função e agenda a próxima execução só depois que ela terminar
function repetir(funcao, intervalo) {
    async function ciclo() {
        await funcao();
        setTimeout(ciclo, intervalo);
    }
    ciclo();
}

// Evita que caracteres especiais vindos do banco quebrem o HTML
function escapar(texto) {
    var original = String(texto);
    var resultado = "";

    for (var i = 0; i < original.length; i++) {
        var c = original[i];
        if (c == "&") {
            resultado += "&amp;";
        } else if (c == "<") {
            resultado += "&lt;";
        } else if (c == ">") {
            resultado += "&gt;";
        } else if (c == '"') {
            resultado += "&quot;";
        } else if (c == "'") {
            resultado += "&#39;";
        } else {
            resultado += c;
        }
    }

    return resultado;
}

// Converte "2026-11-17" em "17/11"
function formatarData(data) {
    var partes = data.slice(0, 10).split("-");
    return partes[2] + "/" + partes[1];
}

// Formata número decimal com 1 casa e vírgula (ex.: 12.5 -> "12,5")
function formatarDecimal(numero) {
    return numero.toFixed(1).replace(".", ",");
}

// Formata minutos em "45 min", "2 h 05 min" ou "3 dias"
function formatarDuracao(minutos) {
    minutos = Math.round(minutos);
    if (minutos < 60) {
        return minutos + " min";
    }
    if (minutos >= 24 * 60) {
        var dias = Math.floor(minutos / (24 * 60));
        var unidade = dias == 1 ? "dia" : "dias";
        return dias + " " + unidade;
    }
    var horas = Math.floor(minutos / 60);
    var resto = minutos % 60;
    var restoTexto = resto < 10 ? "0" + resto : String(resto);
    return horas + " h " + restoTexto + " min";
}

// Retorna o nome amigável da fase de desenvolvimento
function nomeFase(fase) {
    if (fase == "enraizamento") {
        return "Enraizamento";
    } else if (fase == "brotamento") {
        return "Brotamento";
    } else if (fase == "crescimento") {
        return "Crescimento";
    } else if (fase == "floracao") {
        return "Floração";
    }
    return fase;
}

// Mostra (ou esconde, se o texto vier vazio) a barra de aviso no topo da tela
function mostrarAviso(texto) {
    var aviso = document.getElementById("aviso");
    aviso.textContent = texto;
    if (texto) {
        aviso.style.display = "block";
    } else {
        aviso.style.display = "none";
    }
}

// Atualiza a data e a hora exibidas no cabeçalho do dashboard
function mostrarDataHora() {
    var agora = new Date();
    var data = agora.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    var hora = agora.toLocaleTimeString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit"
    });

    document.getElementById("data_hora").innerHTML = data + " · " + hora;
}

mostrarDataHora();
setInterval(mostrarDataHora, 30000);
