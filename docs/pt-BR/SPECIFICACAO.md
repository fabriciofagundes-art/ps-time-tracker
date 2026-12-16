# PS Time Tracker — especificação inicial (v0.0)

Projeto gratuito, de código aberto e funcionamento local para documentar o processo criativo no Photoshop. Destinado a trabalho profissional, estudo, hobby e colaboração. **Projeto em desenvolvimento.**

## Funcionalidades
- Cronômetro por arquivo, etapa e artista; etapas personalizáveis, renomeáveis, reordenáveis, reutilizáveis e passíveis de exclusão com tratamento explícito do histórico.
- Ao abrir/criar documento, consultar metadados automaticamente. Com histórico: escolher artista existente ou cadastrar um novo; continuar a última etapa daquele artista, retomar outra ou criar nova. Sem histórico: cadastrar primeira etapa. Sempre permitir não rastrear.
- Perfis locais, sem cadastro online, com identificadores únicos. Etapas compartilhadas e sessões individuais; colaboração sequencial entre máquinas. Mesclagem de cópias editadas simultaneamente fica para o futuro.
- **Modo de registro** por etapa. **Contínuo** conta mesmo ao mudar de janela. **Janela ativa** pausa ao minimizar o Photoshop ou mudar de aplicativo e retoma ao voltar. **Documento ativo** também pausa ao trocar de documento e retoma ao voltar ao PSD da sessão.
- Nos três modos, a pausa por inatividade é opcional e o limite é informado em minutos. A detecção funciona em primeiro plano no Photoshop. O cronômetro retoma automaticamente quando você volta à atividade e o modo selecionado permite contar. Uma pausa manual sempre exige clicar em **Retomar**.
- Acompanhamento financeiro opcional por documento. O artista informa o valor-hora e o **Orçamento do projeto**, o preço total cobrado pelo serviço. Use a mesma moeda nos dois campos, com duas casas decimais. O painel multiplica o valor-hora pelo tempo total do PSD e mostra se o custo estimado ficou abaixo, igual ou acima do orçamento. A remoção dos valores gravados faz parte da etapa de privacidade.
- Metadados XMP em namespace próprio e cache local de recuperação (proposta: a cada 15 segundos); preservar metadados alheios, evitar duplicidade, indicar gravação pendente e não salvar a arte à força. O arquivo precisa ser salvo para a persistência portátil.
- **Adicionar tempo** registra uma duração positiva para um artista em uma etapa. O painel soma esse tempo ao total e ao custo estimado. As sessões cronometradas, os ajustes anteriores e os motivos já gravados permanecem no histórico.
- O **Tracker** permite alternar entre **Esta sessão**, **Etapa atual** e **Tempo total**. A aba **Orçamento** apresenta a comparação de custo e orçamento. **Histórico** apresenta barras empilhadas por artista (total e etapas) e lista rolável de sessões e ajustes. As novas sessões registram a data local de início; inclusões manuais registram a data da inclusão. Registros antigos sem data exibem um traço. A sessão atual participa dos totais sem duplicação. **Pomodoro** oferece cronômetro independente de foco e pausas.
- **Importar registro** copia a duração e a atribuição de um PSD salvo escolhido pelo artista para um documento sem registro. O novo documento recebe uma identidade própria. A importação exclui valores financeiros e os motivos livres de inclusões antigas.
- Privacidade: pressione **Apagar registro** no resumo para remover tempos, sessões, artistas, etapas, valores e orçamento. O aviso do fechamento nativo oferece reabrir o PSD para limpar. Salve o PSD e confira a confirmação antes da entrega.
- Relatórios: visão global com gráfico de pizza/rosca, total consolidado por etapa, percentuais e total geral; visão por artista com barras individuais/comparativas; tabela cruzada etapa × artista com totais. Filtros de período, artista, etapa e sessões; exportação CSV/PDF e JSON opcional. Horas consolidadas são horas-pessoa, não duração de calendário. Calcular totais a partir das sessões.

## Próximos passos
A prova de conceito v0.1 validou XMP e eventos do Photoshop em PSDs sintéticos. O protótipo v0.2 implementa o núcleo do cronômetro e os três modos de contagem. As verificações e limitações estão no [relatório de continuidade](../HANDOFF.md). A v0.3 adiciona artistas, etapas e sessões em memória. A v0.4 gravou o histórico num PSD sintético e recuperou uma sessão pendente após recarregar o plugin no Photoshop 27.11.2. O teste pelo terminal está no [guia local](../LOCAL_TESTING.md). A v0.5 permite iniciar, pausar, retomar e encerrar uma sessão no painel, escolher artista e etapa e revisar a recuperação local. Experimente com um PSD sintético no [roteiro prático](TESTE-DO-PAINEL.md).

Documentação complementar: [arquitetura](../ARCHITECTURE.md), [roadmap](../ROADMAP.md), [especificação em inglês](../SPECIFICATION.md). Licença: GNU GPL v3.

## Atualização v0.5.4

Janela ativa e Documento ativo passam a observar também o evento específico de minimização. A inatividade nativa do Photoshop recebe sinais adicionais de movimento do cursor e teclas dentro do painel do plugin. O prazo continua em minutos e a pausa manual tem prioridade. A observação direta desses sinais na tela de pintura e nos painéis nativos ainda precisa de validação.

## Pomodoro
Cronômetro regressivo independente dos registros de trabalho: foco (25 min), pausa curta (5 min), pausa longa (15 min) a cada quatro rodadas, valores personalizáveis, início automático de foco/pausas após iniciar o cronômetro, reiniciar, pular e zerar ciclo. Preferências locais; aviso visual e alerta sonoro suave na conclusão natural de foco ou pausa, mesmo em outra aba. Sons ativados por padrão, com opção de silenciar e prévia nas configurações. Ações manuais são silenciosas. Mantém a navegação atual durante a sessão do Tracker, pausa ao finalizar a sessão e não altera o PSD ou o orçamento. A reprodução nativa requer UXP 9.1+ (Photoshop 27.4 ou posterior); validação real pendente. Notificações do sistema não incluídas.

Para a v1.0, os alertas devem tocar com o Photoshop em primeiro plano, atrás de outro aplicativo e minimizado. O funcionamento com o painel recolhido depende de o Photoshop manter a sessão ativa. O experimento carrega os sinos do pacote do plugin em um WebView local. Os resultados e as pendências estão no [relatório de validação](../POMODORO_AUDIO.md).
