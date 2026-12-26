# Documentação

- Mantenha README e exemplos executáveis atualizados com o comportamento real.
- Decisões arquiteturais duráveis vão em `docs/adr/NNNN-slug.md` (MADR adaptado do kit), indexadas em `docs/adr/README.md`; nascem como `Proposed` e viram `Accepted` após aprovação. ADR aceita é imutável e só muda por nova ADR que a superseda (a antiga vira `Superseded` quando a nova é aceita).
- Especificações de features multi-etapas ou mudanças de contrato/interface vão em `docs/specs/NNNN-slug.md`, com requisitos `RF-*` e critérios de aceite `CA-*`, indexadas em `docs/specs/README.md`; nascem como `Proposed` e viram `Accepted` após aprovação.
- Sempre atualize o índice ao criar ou alterar o status de ADR/Spec; `bota doctor` exige que todos os arquivos `NNNN-slug.md` estejam indexados.
- Documente contratos, entradas, saídas e erros relevantes.
- Evite documentação duplicada; prefira uma fonte canônica e links.
- Registre limitações e lacunas conhecidas sem maquiagem.
