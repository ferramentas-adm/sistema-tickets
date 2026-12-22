# 0029 – Documentos das empresas clientes no banco, comprimidos

- Data: 2026-12-22
- Status: Aceita

## Contexto

Os arquivos de Meus documentos ficavam no bucket `documentos-clientes` do Supabase Storage. O arquivo era gravado antes do fim da transação, e uma falha deixava objeto órfão no bucket.

> A confirmar: o motivo principal da mudança (custo, espaço ou backup) não está registrado no código.

## Decisão

O arquivo novo fica em `tickets.documentos_arquivos`, comprimido sem perda (brotli nível 5; como veio, quando comprimir não diminui). O SHA-256 do original é conferido a cada download. O download passa pela API, com um link de 5 minutos (`GET /documentos/{id}/arquivo?token=`). Anexos de chamado e de contato continuam no Storage.

## Consequências

- Envio de documento sem órfão: arquivo e linha entram na mesma transação.
- O banco cresce com os arquivos, e o backup do banco fica maior.
- O download passa pelo servidor Node, que carrega o arquivo inteiro na memória.
- Os arquivos antigos precisam de `scripts/comprimir-documentos.mjs`. Até lá, saem do Storage.
