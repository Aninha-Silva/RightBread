import { expect, test } from '@playwright/test';
import { criarProduto, limparTabelas, poolDeTeste } from '../tests/helpers/banco';

const pool = poolDeTeste();

test.beforeEach(async () => {
  await limparTabelas(pool);
});

test.afterAll(async () => {
  await pool.end();
});

test('C1: cadastra o produto e o exibe na lista com seus valores', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Você ainda não tem produtos')).toBeVisible();

  await page.getByLabel('Nome').fill('Bolo de cenoura');
  await page.getByLabel('Custo unitário (R$)').fill('5,5');
  await page.getByLabel('Preço de venda (R$)').fill('1234,56');
  await page.getByRole('button', { name: 'Cadastrar' }).click();

  const linha = page.getByRole('row', { name: /Bolo de cenoura/ });
  await expect(linha).toBeVisible();
  await expect(linha.getByRole('cell').nth(1)).toHaveText(/^R\$\s5,50$/);
  await expect(linha.getByRole('cell').nth(2)).toHaveText(/^R\$\s1\.234,56$/);
  await expect(page.getByText('Você ainda não tem produtos')).toBeHidden();
  await expect(page.getByLabel('Nome')).toHaveValue('');
});

test('C1: o produto cadastrado continua na lista depois de recarregar a página', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Nome').fill('Pão de queijo');
  await page.getByLabel('Custo unitário (R$)').fill('1,2');
  await page.getByLabel('Preço de venda (R$)').fill('3,5');
  await page.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(page.getByRole('row', { name: /Pão de queijo/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('row', { name: /Pão de queijo/ })).toBeVisible();
});

test('C8: erros de validação aparecem junto de cada campo e nada é gravado', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Cadastrar' }).click();

  await expect(page.getByText('Informe o nome do produto.')).toBeVisible();
  await expect(page.getByText('Informe um valor válido, como 3,50.')).toBeVisible();
  await expect(page.getByText('Informe um valor válido, como 7,00.')).toBeVisible();
  await expect(page.getByLabel('Nome')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('row')).toHaveCount(0);
});

test('C8: nome repetido (outra caixa) mostra o erro do servidor junto do campo Nome', async ({ page }) => {
  await criarProduto(pool, { nome: 'Pão francês' });
  await page.goto('/');
  await expect(page.getByRole('row', { name: /Pão francês/ })).toBeVisible();

  await page.getByLabel('Nome').fill('PÃO FRANCÊS');
  await page.getByLabel('Custo unitário (R$)').fill('0,5');
  await page.getByLabel('Preço de venda (R$)').fill('1');
  await page.getByRole('button', { name: 'Cadastrar' }).click();

  await expect(page.locator('#erro-nome')).toHaveText('Já existe um produto com esse nome.');
  await expect(page.getByRole('row')).toHaveCount(2); // cabeçalho + 1 produto
});
