# Testar o painel no Photoshop

Use a sessão de teste com o Photoshop 27.11.2 e o UXP Developer Tool abertos. Salve seu trabalho por conta própria e comece com o Photoshop sem documentos abertos.

1. Abra o PowerShell 7 (`pwsh`) na pasta do repositório. Execute o comando abaixo. Ele cria e abre um PSD sintético de 32 × 32 pixels no ambiente de teste.

       .\scripts\test-timer-host.ps1 -PhotoshopVersion 27.11.2 -Demo

2. No menu **Plugins**, abra **PS Time Tracker Host Test → PS Time Tracker - Teste pratico**. Clique em **Agora não** para experimentar a recusa. O arquivo deve continuar sem alterações.
3. Clique em **Acompanhar documento**. Use um pseudônimo ou deixe o nome em branco. Digite **Esboço** como nome da etapa e escolha **Livre**. Clique em **Iniciar sessão**.
4. Espere alguns segundos. Clique em **Pausar**, aguarde e confira se o tempo parou. Clique em **Retomar**, espere mais um pouco e clique em **Encerrar sessão**. O tempo encerrado aparece em **Histórico**.
5. Salve o PSD de teste com **Ctrl+S**. O painel deve mostrar **Histórico salvo no PSD**. Antes de salvar, o tempo já pode estar no documento aberto e na cópia local de recuperação.
6. Em **Configurações**, você pode mudar o modo inicial das próximas etapas. O modo **Livre** conta mesmo com outra janela ativa. Nos modos **Photoshop em primeiro plano** e **Documento ativo**, a contagem depende da confirmação de foco pelo Photoshop.

## Ajustar o tamanho do painel

Se o painel aparecer junto à coluna de ícones, arraste a **aba com o nome do plugin** para uma área livre do Photoshop. Com o painel flutuando, arraste a borda ou o canto inferior direito para ajustar o tamanho. Se preferir deixá-lo encaixado na lateral, arraste a divisória entre a coluna de painéis e a área da imagem para alargar a coluna. Quando faltar altura, role dentro do painel para chegar aos controles. [Guia de painéis da Adobe](https://helpx.adobe.com/photoshop/desktop/get-started/learn-the-basics/stack-floating-panels.html)

Se a demonstração já estava aberta antes da atualização, encerre a sessão, feche o PSD sintético e execute o comando de descarregamento que apareceu no terminal. Rode `-Demo` novamente com o Photoshop vazio para gerar uma demonstração com as dimensões atualizadas.

Para terminar, encerre qualquer sessão, feche o PSD sintético e execute no PowerShell o comando de descarregamento que a demonstração imprimiu. Cada execução usa seu próprio arquivo e identificador. Use somente dados inventados no teste.

Para repetir automaticamente o teste de recuperação, comece outra vez com o Photoshop vazio e troque `-Demo` por `-Panel`. O roteiro automatizado salva, reabre e descarta alterações apenas no PSD que ele próprio gerou.
