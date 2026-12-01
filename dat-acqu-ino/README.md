<img src="https://user-images.githubusercontent.com/46379117/189931169-9df7b283-bf43-4af4-8154-b1669862090e.png" width="1000px">

_Data Acquisition Arduino API = API Arduino para Aquisição de Dados_

<hr>

# Como usar

1. Certifique-se de que o Arduino está em funcionamento e capturando dado do sensor, seja ele analógico ou digital.

1. Clone este repositório em sua máquina.

1. Acesse o arquivo **main.js** e parametrize:

- Gostaria de efetuar a inserção dos dados capturados no Banco de Dados? **Linha 11 - HABILITAR_OPERACAO_INSERIR;**

- Para configurar o banco de dados: ajuste as credenciais em **CONFIG_BANCO** e os ids dos sensores em **SENSORES_ARDUINO**. Os dados são inseridos na tabela `leitura`.

4. Acesse o local deste repositório no terminal (GitBash ou VSCode) e execute os comandos abaixo:

```
npm i
``` 
_O comando acima irá instalar as bibliotecas necessárias para o funcionamento da API. As bibliotecas a serem instaladas estão listadas no arquivo **package.json** então é muito importante que este não seja alterado. Será criada uma nova pasta/diretório chamado **node_modules** quando o comando for finalizado, que é onde as bibliotecas estão localizadas. Não altere a pasta/diretório._

```
npm start
``` 

_O comando acima irá iniciar sua API e efetuar os comandos de acordo com a sua parametrização feita nos passos anteriores._

5. As leituras aparecem no dashboard da aplicação **web** (página "Estufas e sensores"). Ajuste **SENSORES_ARDUINO** em **main.js** com o idSensor de cada valor enviado pelo Arduino. Sem Arduino, use `npm run simular` (grava leituras **falsas** na tabela `leitura`).

6. Caso queira parar a API, tecle **CTRL+C** no terminal em que a API está rodando.
