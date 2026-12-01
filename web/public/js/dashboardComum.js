// Funções usadas por todas as telas do dashboard

// sem login não há como saber de qual empresa são os dados
if (!sessionStorage.ID_EMPRESA) {
    window.location.replace("../login.html")
}
let id_empresa = sessionStorage.ID_EMPRESA

async function chamarApi(caminho, opcoes) {
    let resposta
    try {
        resposta = await fetch(`/monitoramento/empresas/${id_empresa}${caminho}`, opcoes)
    } catch (erro) {
        throw new Error("Não foi possível falar com o servidor. Ele está rodando?")
    }
    let corpo = await resposta.json().catch(function () { return {} })
    if (!resposta.ok) {
        throw new Error(corpo.mensagem || `Erro ${resposta.status} na API.`)
    }
    return corpo
}

// executa a função e agenda a próxima só depois que ela terminar
function repetir(funcao, intervalo) {
    async function ciclo() {
        await funcao()
        setTimeout(ciclo, intervalo)
    }
    ciclo()
}

// textos vindos do banco passam por aqui antes de entrar no HTML
function escapar(texto) {
    return String(texto).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    })
}

// "2026-11-17" -> "17/11"
function formatarData(data) {
    let partes = data.slice(0, 10).split("-")
    return `${partes[2]}/${partes[1]}`
}

function formatarDecimal(numero) {
    return numero.toFixed(1).replace(".", ",")
}

function formatarDuracao(minutos) {
    minutos = Math.round(minutos)
    if (minutos < 60) {
        return `${minutos} min`
    }
    if (minutos >= 24 * 60) {
        let dias = Math.floor(minutos / (24 * 60))
        return `${dias} ${dias == 1 ? "dia" : "dias"}`
    }
    let resto = String(minutos % 60).padStart(2, "0")
    return `${Math.floor(minutos / 60)} h ${resto} min`
}

function nomeFase(fase) {
    let nomes = { enraizamento: "Enraizamento", brotamento: "Brotamento", crescimento: "Crescimento", floracao: "Floração" }
    return nomes[fase] || fase
}

// mostra (ou esconde, com texto vazio) o aviso no topo da tela
function mostrarAviso(texto) {
    let aviso = document.getElementById("aviso")
    aviso.textContent = texto
    aviso.style.display = texto ? "block" : "none"
}

function mostrarDataHora() {
    let agora = new Date()
    let data = agora.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
    let hora = agora.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })

    document.getElementById("data_hora").innerHTML = `${data} · ${hora}`
}

mostrarDataHora()
setInterval(mostrarDataHora, 30000)
