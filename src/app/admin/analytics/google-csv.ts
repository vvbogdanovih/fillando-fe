// Google quotes decimal commas. Product titles can contain newlines and escaped quotes.
function records(text: string) {
	const rows: string[][] = []
	let quoted = false,
		field = '',
		row: string[] = []
	const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n'
	for (let i = 0; i < source.length; i++) {
		const c = source[i]
		if (c === '"') {
			if (quoted && source[i + 1] === '"') {
				field += '"'
				i++
			} else quoted = !quoted
		} else if (!quoted && (c === ',' || c === '\n')) {
			row.push(field.trim())
			field = ''
			if (c === '\n') {
				if (row.some(Boolean)) rows.push(row)
				row = []
			}
		} else field += c
	}
	if (quoted) throw Error('Незакриті лапки у CSV.')
	return rows
}

function amount(raw: string, integer = false) {
	const v = raw
		?.replace(/\s/g, '')
		.replace(/(грн|₴|UAH)$/i, '')
		.replace(',', '.')
	if (
		!v ||
		!/^\d+(\.\d{1,2})?$/.test(v) ||
		Number(v) > 1e9 ||
		(integer && !Number.isInteger(Number(v)))
	)
		throw Error('Перевір формат чисел і валюту у звіті. Потрібні суми у гривнях.')
	return Number(v)
}

export function parseProducts(text: string) {
	const rows = records(text)
	const start = rows.findIndex(r => r.includes('Ідентифікатор елемента'))
	const header = rows[start] ?? []
	const names = [
		'Ідентифікатор елемента',
		'Назва',
		'Код валюти',
		'Кліки товарів',
		'Вартість',
		'Конверсії',
		'Цінність конв.'
	]
	if (names.some(n => !header.includes(n)) || rows.length === start + 1)
		throw Error('Потрібен CSV «Звіт про товари» з вартістю і цінністю конверсій.')
	const products = rows
		.slice(start + 1)
		.map(row => {
			if (row.length !== header.length)
				throw Error('Кількість полів не збігається із заголовком CSV.')
			const [sku, title, currency, clicks, spend, conversions, value] = names.map(
				n => row[header.indexOf(n)]
			)
			if (!sku || currency !== 'UAH')
				throw Error('Перевір ідентифікатори товарів і валюту UAH.')
			return {
				sku,
				title,
				clicks: amount(clicks, true),
				spend: amount(spend),
				conversions: amount(conversions),
				value: amount(value)
			}
		})
		.sort((a, b) => b.spend - a.spend)
	return { period: start > 0 ? rows[start - 1].join(' ') : 'Період із файлу', products }
}
