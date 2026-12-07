import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { HomeCategoryMenu, MENU_ROWS } from './HomeCategoryMenu'

const roots = Array.from({ length: 40 }, (_, i) => ({
	href: `/c${i}`,
	label: `Категорія ${i}`,
	image: null
}))
/** The rows above the separator: everything but «Усі товари» and «Прайс-лист». */
const rowsAbove = () => screen.getAllByRole('link').length - 2

describe('HomeCategoryMenu', () => {
	afterEach(cleanup)

	it.each([
		[true, true],
		[false, true],
		[false, false]
	])('keeps one height however many roots: on sale %s, new %s', (onSale, newest) => {
		render(<HomeCategoryMenu categories={roots} onSale={onSale} newest={newest} />)
		expect(rowsAbove()).toBe(MENU_ROWS)
		expect(screen.getByRole('link', { name: 'Усі товари' })).toHaveAttribute('href', '/catalog')
	})

	it('lists every root of a small tree', () => {
		render(<HomeCategoryMenu categories={roots.slice(0, 3)} onSale={false} newest />)
		expect(rowsAbove()).toBe(4)
	})
})
