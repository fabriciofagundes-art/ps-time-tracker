# Testar o painel no Photoshop

Use a sessão de teste com o Photoshop 27.11.2 e o UXP Developer Tool abertos. Salve seu trabalho por conta própria e comece com o Photoshop sem documentos abertos.

1. Abra o PowerShell 7 (`pwsh`) na pasta do repositório. Execute o comando abaixo. Ele cria e abre um PSD sintético de 32 × 32 pixels no ambiente de teste.

       .\scripts\test-timer-host.ps1 -PhotoshopVersion 27.11.2 -Demo

2. No menu **Plugins**, abra **PS Time Tracker Host Test → PS Time Tracker - Teste pratico**. Clique em **Agora não** para experimentar a recusa. O arquivo deve continuar sem alterações.
3. Clique em **Acompanhar documento**. Use um pseudônimo ou deixe o nome em branco. Digite **Esboço** como nome da etapa e escolha **Contínuo** em **Modo de registro**. Clique em **Iniciar sessão**.
4. Espere alguns segundos. Clique em **Pausar**, aguarde e confira se o tempo parou. Clique em **Retomar**, espere mais um pouco e clique em **Encerrar sessão**. O tempo encerrado aparece em **Histórico**.
5. Salve o PSD de teste com **Ctrl+S**. O painel deve mostrar **Histórico salvo no PSD**. Antes de salvar, o histórico pode estar no documento aberto e na cópia local de recuperação. Feche e reabra **o mesmo PSD** para conferir. O painel mostra **Tempo registrado** automaticamente, com três casas decimais. **Recuperação disponível** aparece quando existe uma cópia local mais recente do que a versão do PSD.
6. Para comparar os modos, encerre a sessão antes de escolher outro. Em **Contínuo**, o tempo continua ao trocar para o navegador. Em **Janela ativa**, o contador pausa ao trocar de aplicativo ou minimizar o Photoshop e retoma ao voltar. Em **Documento ativo**, selecionar outro PSD também pausa a sessão e voltar ao PSD original a retoma. Em **Configurações**, você pode escolher o modo de registro para novas etapas.
7. Para testar **Pausar por inatividade**, marque a opção em qualquer modo e digite **1**. Inicie a sessão e deixe o Photoshop em primeiro plano por um minuto sem interagir. O painel deve indicar **Pausado por inatividade**. Volte a interagir com o Photoshop e observe se o cronômetro retoma sozinho. Uma pausa feita com o botão **Pausar** sempre exige clicar em **Retomar**.

### Orçamento do projeto

Depois de escolher acompanhar um PSD sintético, marque **Acompanhar orçamento e custo**. Preencha **Valor-hora do projeto** e **Orçamento do projeto**, que é o preço total cobrado. Digite os dois na mesma moeda. O campo completa as casas decimais ao sair ou aplicar. Por exemplo, `80` vira `80,00`.

Clique em **Aplicar valores do projeto**, inicie uma sessão e acompanhe o custo estimado. O cálculo usa o tempo acumulado do PSD e o da sessão em andamento. Com valor-hora de **80,00**, orçamento de **1000,00** e **10 horas** de trabalho, o painel mostra custo de **800,00** e folga de **200,00**. Com **13 horas**, o custo fica em **1040,00** e excede o orçamento em **40,00**. Salve o PSD para persistir as alterações.

### Privacidade antes da entrega

1. Com um PSD de teste acompanhado, clique em **Fechar com privacidade…**. **Cancelar** volta ao documento e **Fechar mantendo dados** usa o fechamento do Photoshop.
2. Clique em **Apagar dados** para remover todo o histórico do tracker. Se houver uma sessão em andamento, o painel a encerra e apaga sua recuperação local identificada.
3. Salve o PSD. Aguarde **Remoção do histórico confirmada no PSD salvo** e confira ao reabrir que o painel não mostra tempo nem valores.
4. Se fechar normalmente pelo X da aba ou por **Ctrl+W**, o aviso de um PSD acompanhado aparece depois do fechamento. Use **Reabrir para apagar…**, selecione o PSD e confirme a limpeza.

Para preservar o histórico de trabalho, abra **Fechar com privacidade… → Criar cópia limpa**. O Photoshop abre a duplicata com **- entrega** no nome. Salve essa aba como um **novo PSD** e aguarde a confirmação da limpeza antes de enviar. Use a aba original para continuar registrando tempo.

### Incluir horas manualmente

1. Com a sessão encerrada, clique em **Incluir horas…** e confira o artista e a etapa selecionados.
2. Informe a duração no formato `hh:mm:ss` e descreva o motivo. Use `00:15:00` para registrar quinze minutos trabalhados fora do Photoshop.
3. Clique em **Registrar horas**. Confira o total atualizado e use **Ver correções** para consultar o motivo e a atribuição. Salve o PSD para guardar a inclusão.

### Reutilizar etapas em outro PSD

1. No PSD com as etapas prontas, abra **Presets de etapas…**, dê um nome ao preset e clique em **Salvar etapas deste PSD**.
2. Em outro PSD acompanhado, abra **Presets de etapas…**, escolha o preset e clique em **Aplicar a este PSD**. As etapas adicionadas mantêm a ordem e a política de registro do preset. As etapas que já existem ficam como estão.
3. Salve o PSD de destino. Para remover um preset da biblioteca local, selecione-o e clique em **Excluir preset**. As etapas que você já aplicou continuam nos respectivos PSDs.

## Ajustar o tamanho do painel

Procure a alça no **canto inferior direito**. Se o painel estiver aberto a partir de uma coluna recolhida, arraste o **ícone do plugin na coluna** para uma área livre do Photoshop ou encaixe-o junto a **Camadas**. Para alargar um painel encaixado, arraste a divisória entre a coluna e a imagem. Os controles também ficam acessíveis pela rolagem interna. [Painéis recolhidos no Photoshop](https://helpx.adobe.com/photoshop/desktop/get-started/learn-the-basics/collapse-expand-icons.html)

Se a demonstração já estava aberta antes da atualização, encerre a sessão, feche o PSD sintético e execute o comando de descarregamento que apareceu no terminal. Rode `-Demo` novamente com o Photoshop vazio para gerar uma demonstração com as dimensões atualizadas.

## Reabrir um teste anterior com o painel atualizado

Se o PSD era de uma demonstração anterior, use o identificador `run-…` que apareceu no comando de descarregamento ou no nome do PSD. Descarregue a demonstração anterior e comece com o Photoshop vazio. Depois execute o comando, trocando `run-…` pelo identificador completo:

    .\scripts\test-timer-host.ps1 -PhotoshopVersion 27.11.2 -Demo -FromRun 'run-…'

A demonstração abre uma cópia do PSD sintético já salvo. O PSD anterior é preservado, e a cópia leva o histórico gravado no arquivo. A recuperação local pertence à execução original.

Para terminar, encerre qualquer sessão, feche o PSD sintético e execute no PowerShell o comando de descarregamento que a demonstração imprimiu. Cada execução usa seu próprio arquivo e identificador. Use somente dados inventados no teste.

Para repetir automaticamente o teste de recuperação, comece outra vez com o Photoshop vazio e troque `-Demo` por `-Panel`. O roteiro automatizado salva, reabre e descarta alterações apenas no PSD que ele próprio gerou.
