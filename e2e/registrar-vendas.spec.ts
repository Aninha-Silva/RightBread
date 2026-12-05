import { expect, test, type Page } from '@playwright/test';
import { criarProduto, criarVenda, limparTabelas, listarVendas, poolDeTeste } from '../tests/helpers/banco';

const pool = poolDeTeste();
const DATA = '2026-01-15'; // no passado, para nunca virar "data futura"

let pao: number;
let broa: number;

test.beforeEach(async () => {
  await limparTabelas(pool);
  pao = await criarProduto(pool, { nome: 'Pão francês' });
  broa = await criarProduto(pool, { nome: 'Broa de milho' });
});

test.afterAll(async () => {
  await pool.end();
});

async function abrirRegistrarVendas(page: Page) {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Registrar Vendas' }).click();
  await expect(page.getByLabel('Pão francês')).toBeVisible();
}

test('C2: grava as vendas na data escolhida e exibe o total de itens registrados', async ({ page }) => {
  await abrirRegistrarVendas(page);
  await page.getByLabel('Data').fill(DATA);
  await page.getByLabel('Pão francês').fill('120');
  await page.getByLabel('Broa de milho').fill('0');
  await page.getByRole('button', { name: 'Salvar Dia' }).click();

  await expect(page.getByText('Total de itens registrados: 2')).toBeVisible();
  expect(await listarVendas(pool)).toEqual([
    { produto_id: pao, data: DATA, quantidade: 120 },
    { produto_id: broa, data: DATA, quantidade: 0 },
  ]);
});

test('C2: campo em branco fica sem registro e não entra no total', async ({ page }) => {
  await abrirRegistrarVendas(page);
  await page.getByLabel('Data').fill(DATA);
  await page.getByLabel('Pão francês').fill('50');
  await page.getByRole('button', { name: 'Salvar Dia' }).click();

  await expect(page.getByText('Total de itens registrados: 1')).toBeVisible();
  expect(await listarVendas(pool)).toEqual([{ produto_id: pao, data: DATA, quantidade: 50 }]);
});

test('C2: salvar uma data já registrada substitui os produtos enviados e mantém os demais', async ({ page }) => {
  await criarVenda(pool, { produto_id: pao, data: DATA, quantidade: 100 });
  await criarVenda(pool, { produto_id: broa, data: DATA, quantidade: 40 });

  await abrirRegistrarVendas(page);
  await page.getByLabel('Data').fill(DATA);
  await page.getByLabel('Pão francês').fill('80');
  await page.getByRole('button', { name: 'Salvar Dia' }).click();

  await expect(page.getByText('Total de itens registrados: 1')).toBeVisible();
  expect(await listarVendas(pool)).toEqual([
    { produto_id: pao, data: DATA, quantidade: 80 },
    { produto_id: broa, data: DATA, quantidade: 40 },
  ]);
});

test('C2: a data padrão é hoje e o seletor não aceita data futura', async ({ page }) => {
  await abrirRegistrarVendas(page);
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  await expect(page.getByLabel('Data')).toHaveValue(hoje);
  await expect(page.getByLabel('Data')).toHaveAttribute('max', hoje);
});

test('C8: quantidade inválida mostra erro junto do campo e nada é gravado', async ({ page }) => {
  await abrirRegistrarVendas(page);
  await page.getByLabel('Pão francês').fill('2,5');
  await page.getByRole('button', { name: 'Salvar Dia' }).click();

  await expect(page.locator(`#erro-qtd-${pao}`)).toHaveText('Use um número inteiro, como 12.');
  await expect(page.getByText(/Total de itens registrados/)).toBeHidden();
  expect(await listarVendas(pool)).toEqual([]);
});

test('C8: tudo em branco ou só zeros pede ao menos uma quantidade e não grava', async ({ page }) => {
  await abrirRegistrarVendas(page);
  await page.getByRole('button', { name: 'Salvar Dia' }).click();
  await expect(page.getByRole('alert')).toHaveText('Informe a quantidade de pelo menos um produto.');

  await page.getByLabel('Pão francês').fill('0');
  await page.getByRole('button', { name: 'Salvar Dia' }).click();
  await expect(page.getByRole('alert')).toHaveText('Informe ao menos uma quantidade maior que zero.');
  expect(await listarVendas(pool)).toEqual([]);
});

test('C2: sem produtos a tela orienta cadastrar o primeiro', async ({ page }) => {
  await limparTabelas(pool);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Registrar Vendas' }).click();
  await expect(page.getByText('Você ainda não tem produtos para registrar vendas.')).toBeVisible();
  await page.getByRole('button', { name: 'Cadastre o primeiro no Catálogo' }).click();
  await expect(page.getByRole('heading', { name: 'Catálogo' })).toBeVisible();
});

test('C2: erro ao carregar os produtos mostra mensagem e permite tentar de novo', async ({ page }) => {
  await page.route('**/produtos', (rota) => rota.abort());
  await page.goto('/');
  await page.getByRole('tab', { name: 'Registrar Vendas' }).click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível conectar ao servidor');

  await page.unroute('**/produtos');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByLabel('Pão francês')).toBeVisible();
});

test('infra: a aba Prever Próxima Semana mostra o aviso de em desenvolvimento', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Prever Próxima Semana' }).click();
  await expect(page.getByText('Em desenvolvimento.')).toBeVisible();
});
