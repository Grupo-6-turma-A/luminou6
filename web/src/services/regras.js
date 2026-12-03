// Regras do monitoramento. Altere aqui para mudar o comportamento das telas.
// Permissão de administrador (alterar limites e fase) é controlada pela coluna usuario.perfil (1 = Admin, 0 = Funcionário).
module.exports = {
    // true: todo usuário logado vê as estufas de todas as empresas
    // false: cada usuário vê só as estufas da própria empresa
    TODOS_VEEM_TODAS_AS_ESTUFAS: true,
    // sensor ativo sem leitura há mais que isso = "sem dados"
    SEM_DADOS_APOS_MIN: 5,
    // uma leitura "vale" até a próxima, mas no máximo por este tempo
    INTERVALO_MAXIMO_MIN: 15,
    // passou do limite em mais que 10% = crítico
    MARGEM_CRITICA: 0.10,
    // usado na estimativa do DLI
    HORAS_DE_LUZ: 12,
    // visão "tempo real" do gráfico: mostra o último minuto, um ponto a cada 2 s
    JANELA_TEMPO_REAL_MIN: 1,
    PASSO_TEMPO_REAL_SEG: 2,
    // maior período aceito no histórico
    MAXIMO_DIAS_HISTORICO: 31
};
