# Testar o painel no Photoshop

Use uma sessão vazia do Photoshop 27.11.2, com o UXP Developer Tool aberto. Salve e feche seu trabalho antes de abrir o PSD sintético.

1. No PowerShell 7, na pasta do repositório, execute:

       .\scripts\test-timer-host.ps1 -PhotoshopVersion 27.11.2 -Demo

2. No menu **Plugins**, abra **PS Time Tracker Host Test → PS Time Tracker - Teste pratico**. Em **Artista**, escolha ou adicione um nome. Em **Etapa**, escolha **Criar etapa…**, digite um nome e selecione o **Modo de registro**. Clique em **Registrar**.
3. Use as setas para ver **Esta sessão**, o total da etapa e o **Tempo total**. Pause com **Ⅱ**, retome com **▶** e confirme com **✓** ao terminar. **Histórico** e **Pomodoro** ficam vazias.
4. Salve o PSD de teste com **Ctrl+S**. Ao reabrir o mesmo arquivo, o resumo mostra o tempo total e a última sessão. Para conferir os milissegundos, passe o cursor sobre os segundos no relógio.
5. Use **Continuar etapa**, **Nova etapa** ou **Adicionar tempo**. Em **Adicionar tempo**, digite `00:15` para incluir 15 minutos, confirme com **✓** e salve o PSD.

### Orçamento e modos de registro

Marque **Monitor financeiro** antes de registrar ou na aba **Orçamento** durante a sessão. Informe o preço-hora e o valor total do projeto na mesma moeda. A aba grava a alteração ao sair do campo e compara o preço do projeto com o custo do tempo registrado. Salve o PSD para guardar os valores.

**Contínuo** conta mesmo fora do Photoshop. **Janela ativa** pausa ao alternar para outro aplicativo ou minimizar o Photoshop, com a minimização pelo ícone da barra de tarefas ainda em revisão. **Documento ativo** também pausa se você selecionar outro PSD. O **Limite de inatividade** é opcional em todos os modos e aceita minutos. Uma pausa manual sempre exige clicar em **▶**.

### Importação e privacidade

- Em um PSD sem registro, use **Importar registro** e selecione outro PSD sintético salvo com histórico. A origem aceita até 128 MiB. Confira o total importado e salve o destino.
- No resumo, pressione **Apagar registro** por pouco mais de um segundo e solte. Um clique rápido mantém os dados. Pelo teclado, confirme a remoção no diálogo. Salve para gravar a limpeza no PSD.
- No fechamento pelo X da aba ou por **Ctrl+W**, o aviso de privacidade pode oferecer **Reabrir para apagar…**. Abra somente o PSD sintético e confirme se quiser remover todos os dados do tracker.

### Comparar o painel com as referências

A referência usa 342 px de largura. Para testar o arranjo flutuante, arraste o ícone do plugin para uma área livre do Photoshop. Em um painel estreito, o anel se ajusta à largura. O Photoshop desenha a barra superior, o menu da janela e a alça. O interior do painel usa a cor e as medidas das referências.

O roteiro `-Layout` registra as posições e dimensões renderizadas dos elementos nas telas, em relação à origem do conteúdo do painel. Use `-Corrections` para conferir a inclusão e a remoção dos dados ou `-Import` para executar a seleção da origem sintética.

Ao terminar uma demonstração, encerre a sessão, feche o PSD sintético e execute o comando de descarregamento mostrado pelo PowerShell. Para abrir uma cópia de uma demonstração anterior, comece com o Photoshop vazio e acrescente `-FromRun 'run-…'` ao comando `-Demo`, usando o identificador completo exibido na primeira execução.
