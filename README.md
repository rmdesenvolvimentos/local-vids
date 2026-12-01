# Local Vids — Editor de Histórias & Narração Local

Clone local e leve inspirado no **Google Vids**, feito para rodar 100% no seu PC com **React + Node.js + FFmpeg (`ffmpeg-static`)**, sem limites de navegador para centenas de imagens, vídeos, narração, músicas e legendas automáticas.

## Recursos Principais

* **Importação em massa:** importe pastas inteiras com centenas de imagens em ordem numérica/alfabética (`1, 2, ..., 432`), arraste arquivos ou cole imagens direto do navegador (`Ctrl+V`) em qualquer formato.
* **Vídeos (MP4) como Cenas:** adicione vídeos MP4 como cenas editáveis na timeline, com corte nas bordas esquerda/direita, volume e botão para juntar partes MP4 sem perda de qualidade.
* **Multi-trilha de Áudio & Efeitos (SFX):** trilha de narração com onda sonora, música de fundo com *Auto-Ducking*, trilhas extras e efeitos sonoros arrastáveis na timeline, com corte (`S`), copiar/colar e exclusão (`Delete`).
* **Movimento (Ken Burns) & Transições:** Zoom In/Out, Pan e transições (*Fade*, *Slide*, *Wipe*) aplicáveis em lote ou por cena, além de *Duplicar* e *Copiar/Colar Estilo*.
* **Sincronização ao Vivo (`Espaço`):** dê play na narração e aperte `Espaço` no ritmo da fala para marcar cada troca de cena.
* **Legendas Automáticas (IA Local):** transcrição em Português via `faster-whisper` com destaque palavra por palavra (estilo Karaokê), fontes, cores e exportação `.SRT` + queima no MP4 final via FFmpeg.
* **Player 16:9 com Tela Cheia e Menu de Botão Direito.**

## Como Instalar e Rodar

```bash
npm install
npm --prefix server install
npm --prefix client install
npm run build
npm start
```

Depois acesse: `http://localhost:3456` (ou use `Iniciar_Local_Vids.bat` no Windows).
