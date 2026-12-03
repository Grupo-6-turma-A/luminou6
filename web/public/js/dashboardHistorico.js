// Lógica da tela de Histórico de alertas

var alertas = [];

// Recria as opções de um select vindas do banco, mantendo a escolha atual
function preencherSelect(select, textoTodas, opcoes) {
    var escolhido = select.value;
    var html = "<option value=\"todas\">" + textoTodas + "</option>";

    for (var i = 0; i < opcoes.length; i++) {
        html += "<option value=\"" + escapar(opcoes[i].valor) + "\">" + escapar(opcoes[i].texto) + "</option>";
    }

    select.innerHTML = html;
    select.value = escolhido;
    if (select.selectedIndex == -1) {
        select.value = "todas";
    }
}

// Preenche a tabela de histórico de alertas
function montarTabela(lista) {
    var tbody = document.getElementById("lista_alertas");
    var html = "";

    for (var i = 0; i < lista.length; i++) {
        var alerta = lista[i];
        var tipoTexto = "Sem dados";
        if (alerta.tipo == "alto") {
            tipoTexto = "▲ Luz alta";
        } else if (alerta.tipo == "baixo") {
            tipoTexto = "▼ Luz baixa";
        }

        var valor = alerta.valor == null ? "sem dados" : alerta.valor;
        var classeStatus = alerta.status == "Ativo" ? "ativo" : "resolvido";

        html += "<tr>" +
            "<td>" + formatarData(alerta.data) + "</td>" +
            "<td>" + alerta.inicio + "</td>" +
            "<td class=\"negrito\">" + escapar(alerta.estufa) + "</td>" +
            "<td>" + escapar(alerta.zona || "-") + "</td>" +
            "<td>" + escapar(alerta.sensor) + "</td>" +
            "<td><span class=\"tipo " + alerta.tipo + "\">" + tipoTexto + "</span></td>" +
            "<td class=\"valor " + alerta.tipo + "\">" + valor + "</td>" +
            "<td>" + formatarDuracao(alerta.duracao) + "</td>" +
            "<td><span class=\"status " + classeStatus + "\">" + alerta.status + "</span></td>" +
        "</tr>";
    }

    tbody.innerHTML = html;
    document.getElementById("sem_resultados").style.display = lista.length == 0 ? "flex" : "none";
}

// Atualiza os contadores de luz alta, luz baixa e problema no sensor
function atualizarIndicadores(lista) {
    var totalAlto = 0;
    var totalBaixo = 0;
    var totalProblema = 0;

    for (var i = 0; i < lista.length; i++) {
        if (lista[i].tipo == "alto") {
            totalAlto++;
        } else if (lista[i].tipo == "baixo") {
            totalBaixo++;
        } else if (lista[i].tipo == "semdados") {
            totalProblema++;
        }
    }

    document.getElementById("total_alto").textContent = totalAlto;
    document.getElementById("total_baixo").textContent = totalBaixo;
    document.getElementById("total_problema").textContent = totalProblema;
}

// Atualiza o subtítulo com o resumo do período e filtros selecionados
function atualizarResumo(total) {
    var selectEstufa = document.getElementById("filtro_estufa");
    var selectZona = document.getElementById("filtro_zona");
    var dataInicio = document.getElementById("data_inicio").value;
    var dataFim = document.getElementById("data_fim").value;

    var textoEstufa = "todas as estufas";
    var textoZona = "todas as zonas";

    if (selectEstufa.value != "todas") {
        textoEstufa = selectEstufa.options[selectEstufa.selectedIndex].text;
    }
    if (selectZona.value != "todas") {
        textoZona = selectZona.value;
    }

    var palavraAlerta = total == 1 ? "alerta" : "alertas";
    document.getElementById("resumo_periodo").textContent =
        formatarData(dataInicio) + " a " + formatarData(dataFim) +
        " · " + textoEstufa + " · " + textoZona + " · " + total + " " + palavraAlerta;
}

// Filtra em memória por estufa, zona e tipo de alerta
function aplicarFiltros() {
    var estufaSelecionada = document.getElementById("filtro_estufa").value;
    var zonaSelecionada = document.getElementById("filtro_zona").value;
    var tipoSelecionado = document.getElementById("filtro_tipo").value;

    var filtrados = [];
    for (var i = 0; i < alertas.length; i++) {
        var alerta = alertas[i];
        var bateEstufa = estufaSelecionada == "todas" || estufaSelecionada == alerta.idEstufa;
        var bateZona = zonaSelecionada == "todas" || zonaSelecionada == alerta.zona;
        var bateTipo = tipoSelecionado == "todos" || tipoSelecionado == alerta.tipo;

        if (bateEstufa && bateZona && bateTipo) {
            filtrados.push(alerta);
        }
    }

    montarTabela(filtrados);
    atualizarIndicadores(filtrados);
    atualizarResumo(filtrados.length);
}

// Busca o histórico na API conforme o período escolhido
async function filtrarAlertas() {
    var campoInicio = document.getElementById("data_inicio");
    var campoFim = document.getElementById("data_fim");
    var inicio = campoInicio.value;
    var fim = campoFim.value;

    if (inicio != "" && fim != "" && inicio > fim) {
        alert("A data inicial não pode ser maior que a data final.");
        return;
    }

    var query = "";
    if (inicio != "") {
        query += "inicio=" + inicio;
    }
    if (fim != "") {
        if (query != "") {
            query += "&";
        }
        query += "fim=" + fim;
    }

    var caminho = query != "" ? "/historico?" + query : "/historico";

    try {
        var dados = await chamarApi(caminho);

        campoInicio.value = dados.inicio;
        campoFim.value = dados.fim;
        alertas = dados.alertas;

        var opcoesEstufa = [];
        for (var i = 0; i < dados.estufas.length; i++) {
            opcoesEstufa.push({ valor: dados.estufas[i].id, texto: dados.estufas[i].nome });
        }

        var opcoesZona = [];
        for (var j = 0; j < dados.zonas.length; j++) {
            opcoesZona.push({ valor: dados.zonas[j], texto: dados.zonas[j] });
        }

        preencherSelect(document.getElementById("filtro_estufa"), "Todas as estufas", opcoesEstufa);
        preencherSelect(document.getElementById("filtro_zona"), "Todas as zonas", opcoesZona);
        document.getElementById("campo_zona").style.display = dados.zonas.length > 0 ? "" : "none";

        mostrarAviso("");
        aplicarFiltros();
    } catch (erro) {
        console.error(erro);
        mostrarAviso(erro.message);
        alertas = [];
        montarTabela([]);
        atualizarIndicadores([]);
        document.getElementById("resumo_periodo").textContent = "-";
    }
}

function limparFiltros() {
    document.getElementById("data_inicio").value = "";
    document.getElementById("data_fim").value = "";
    document.getElementById("filtro_estufa").value = "todas";
    document.getElementById("filtro_zona").value = "todas";
    document.getElementById("filtro_tipo").value = "todos";
    filtrarAlertas();
}

filtrarAlertas();
