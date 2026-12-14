import { isCalendarDay, MAX_PERIOD_DAYS } from './analytics.utils'
import type { AdsDay } from './business.api'

// Google quotes dates and decimal commas. Product titles can contain newlines and escaped quotes.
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

const months = [
	'січ',
	'лют',
	'бер',
	'квіт',
	'трав',
	'черв',
	'лип',
	'серп',
	'вер',
	'жовт',
	'лист',
	'груд'
]
function calendar(raw: string) {
	if (isCalendarDay(raw)) return raw
	const parts = /^(?:[а-яіїє]+,\s*)?(\d{1,2})\s+([а-яіїє]+)\.?\s+(\d{4})(?:\s*р\.?)?$/i.exec(
		String(raw)
	)
	if (parts) {
		const m = months.findIndex(x => parts[2].toLowerCase().startsWith(x)) + 1
		const key = [parts[3], String(m).padStart(2, '0'), parts[1].padStart(2, '0')].join('-')
		if (isCalendarDay(key)) return key
	}
	throw Error('Не вдалося прочитати дату у звіті.')
}

export function parseDaily(files: string[], today: string) {
	const result = new Map<string, AdsDay>()
	for (const file of files) {
		const rows = records(file)
		const start = rows.findIndex(r => r.includes('Дата'))
		const header = rows[start] ?? []
		const columns = [
			['Вартість', 'spend'],
			['Кліки', 'clicks'],
			['Покази', 'impressions'],
			['Цінність конверсії', 'conversion_value'],
			['Цінність конв.', 'conversion_value']
		] as const
		if (
			start < 0 ||
			!header.some(c => ['Вартість', 'Цінність конверсії', 'Цінність конв.'].includes(c)) ||
			rows.length === start + 1
		)
			throw Error('Вибери денний CSV з полями «Дата» і «Вартість» або «Цінність конверсії».')
		for (const row of rows.slice(start + 1)) {
			if (row.length !== header.length)
				throw Error('Кількість полів не збігається із заголовком CSV.')
			const day = calendar(row[header.indexOf('Дата')])
			if (day > today) throw Error('Звіт містить майбутню дату.')
			if (header.includes('Код валюти') && row[header.indexOf('Код валюти')] !== 'UAH')
				throw Error('Потрібен звіт у гривнях.')
			const current: AdsDay = result.get(day) ?? { day }
			for (const [name, key] of columns) {
				const i = header.indexOf(name)
				if (i < 0) continue
				if (current[key] !== undefined)
					throw Error('Повтор показника за ' + day + '. Вибери один підсумок за день.')
				current[key] = amount(row[i], key === 'clicks' || key === 'impressions')
			}
			result.set(day, current)
		}
	}
	if (!result.size || result.size > MAX_PERIOD_DAYS)
		throw Error('За один раз можна додати від 1 до 366 днів.')
	return [...result.values()].sort((a, b) => a.day.localeCompare(b.day))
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
