# GP Performance 1.7 — excluir uma moto dentro do lote

## Como excluir

1. Abra **Estoque → Por lote** e entre no lote desejado.
2. No cartão da moto, clique em **Excluir moto**. A opção também aparece nos detalhes da unidade.
3. Confira modelo, chassi e número do lote, marque a confirmação e clique em **Excluir esta moto**.

Somente essa unidade sai do estoque disponível. O saldo do lote, a quantidade do modelo e os totais do estoque são recalculados. O lote e as outras motos continuam disponíveis.

## Como desfazer

No mesmo lote, mude **Situação** para **Excluídas**. Clique em **Restaurar moto** e confirme. A mesma unidade retorna ao lote, com seu chassi, foto, condição, preço e custo originais.

Uma moto excluída não pode ser vendida, transferida ou editada enquanto estiver fora do estoque. O chassi continua reservado para evitar cadastros duplicados.

## Histórico e financeiro

- Chassi, fotos, despesas, compras e histórico são preservados. A exclusão é reversível.
- O histórico de movimentações registra a exclusão e a restauração da unidade.
- A operação não gera venda, pagamento ou estorno. Despesas vinculadas à moto continuam registradas e despesas a pagar continuam devidas.
- Motos com venda ativa ficam bloqueadas para exclusão. Resolva a venda antes de retirar essa unidade. Outras motos disponíveis do mesmo lote podem ser excluídas.
- Excluir/restaurar funciona com os custos ocultos. A senha de custos e as permissões anteriores continuam válidas.
- Se o lote inteiro estiver excluído, restaure o lote primeiro. Restaurar o lote não recupera automaticamente motos excluídas individualmente nem unidades que tiveram outra saída.

## Atualização no Coolify

Substitua o código pelo conteúdo deste pacote e faça o deploy com **o mesmo volume persistente em `/app/data`**. Não envie nem substitua o banco da loja.

A migração `0011_unit_exclusion.sql` é aplicada automaticamente e acrescenta a identificação das exclusões individuais. As migrações anteriores são mantidas sem alteração. Os registros atuais são preservados e as motos fornecidas não são importadas novamente depois de excluídas.

Validação: TypeScript, compilação de produção e testes automatizados de estoque, exclusão/restauração, financeiro, vendas, concorrência, reinício e privacidade dos custos.
