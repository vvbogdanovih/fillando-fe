import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProductGallery } from './ProductGallery'

afterEach(cleanup)

describe('ProductGallery', () => {
	it('opens the selected photo, zooms and keeps the current photo after closing', () => {
		render(
			<ProductGallery
				name='Товар'
				images={['/one.jpg', '/two.jpg']}
				badge={null}
				archived={false}
			/>
		)
		fireEvent.click(screen.getByRole('button', { name: 'Перейти до фото 2' }))
		fireEvent.click(screen.getByRole('button', { name: 'Відкрити фото: Товар, фото 2' }))
		const viewer = screen.getByRole('dialog')
		fireEvent.click(screen.getByRole('button', { name: 'Збільшити фото' }))
		expect(screen.getByRole('button', { name: 'Зменшити фото' })).toBeInTheDocument()
		fireEvent.keyDown(viewer, { key: 'ArrowLeft' })
		expect(screen.getByRole('button', { name: 'Збільшити фото' })).toBeInTheDocument()
		fireEvent.click(screen.getByRole('button', { name: 'Закрити перегляд' }))
		expect(
			screen.getByRole('button', { name: 'Відкрити фото: Товар, фото 1' })
		).toBeInTheDocument()
	})
	it('pans a zoomed photo and keeps it zoomed after releasing the pointer', () => {
		render(
			<ProductGallery
				name='Товар'
				images={['/one.jpg', '/two.jpg']}
				badge={null}
				archived={false}
			/>
		)
		fireEvent.click(screen.getByRole('button', { name: 'Відкрити фото: Товар, фото 1' }))
		const photo = screen.getByRole('button', { name: 'Збільшити фото' })
		fireEvent.click(photo)
		Object.defineProperties(photo, {
			clientWidth: { value: 320 },
			clientHeight: { value: 240 },
			setPointerCapture: { value: vi.fn() }
		})
		const mouse = { pointerId: 1, pointerType: 'mouse', button: 0 }
		fireEvent.pointerDown(photo, { ...mouse, clientX: 50, clientY: 60 })
		fireEvent.pointerMove(photo, { ...mouse, clientX: 110, clientY: 90 })
		fireEvent.pointerUp(photo, mouse)
		fireEvent.click(photo, { detail: 1 })
		const image = screen.getByRole('img', { name: 'Товар, фото 1' })
		expect(image).toHaveStyle({ transform: 'translate(60px, 30px) scale(2)' })
		fireEvent.wheel(photo, { deltaX: 10, deltaY: 45 })
		expect(image).toHaveStyle({ transform: 'translate(50px, -15px) scale(2)' })
	})
	it('wraps in both directions and advances once during a wheel gesture', () => {
		render(
			<ProductGallery
				name='Товар'
				images={['/one.jpg', '/two.jpg', '/three.jpg']}
				badge={null}
				archived={false}
			/>
		)
		fireEvent.click(screen.getByRole('button', { name: 'Відкрити фото: Товар, фото 1' }))
		const viewer = screen.getByRole('dialog')
		fireEvent.wheel(viewer, { deltaY: -80 })
		fireEvent.wheel(viewer, { deltaY: -40 })
		expect(screen.getByRole('img', { name: 'Товар, фото 3' })).toBeInTheDocument()
		fireEvent.wheel(viewer, { deltaX: 80 })
		expect(screen.getByRole('img', { name: 'Товар, фото 1' })).toBeInTheDocument()
	})
	it('tracks the finger, settles a short drag and wraps a committed swipe', () => {
		render(
			<ProductGallery
				name='Товар'
				images={['/one.jpg', '/two.jpg', '/three.jpg']}
				badge={null}
				archived={false}
			/>
		)
		fireEvent.click(screen.getByRole('button', { name: 'Відкрити фото: Товар, фото 1' }))
		const photo = screen.getByRole('button', { name: 'Збільшити фото' })
		Object.defineProperty(photo, 'clientWidth', { value: 320 })
		const track = screen.getByRole('img', { name: 'Товар, фото 1' }).parentElement
		const point = (clientX: number) => ({ clientX, clientY: 40 })
		fireEvent.touchStart(photo, { touches: [point(50)], changedTouches: [point(50)] })
		fireEvent.touchMove(photo, { touches: [point(70)], changedTouches: [point(70)] })
		expect(track).toHaveStyle({ transform: 'translateX(4.5%) scale(0.98375)' })
		fireEvent.touchEnd(photo, { touches: [], changedTouches: [point(70)] })
		expect(track).toHaveStyle({ transform: 'translateX(0%) scale(1)' })
		fireEvent.touchStart(photo, { touches: [point(50)], changedTouches: [point(50)] })
		fireEvent.touchMove(photo, { touches: [point(150)], changedTouches: [point(150)] })
		fireEvent.touchEnd(photo, { touches: [], changedTouches: [point(150)] })
		expect(screen.getByRole('img', { name: 'Товар, фото 3' })).toBeInTheDocument()
	})
	it('keeps the departing edge photo while it fades during a swipe', () => {
		render(
			<ProductGallery
				name='Товар'
				images={['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg', '/e.jpg']}
				badge={null}
				archived={false}
			/>
		)
		fireEvent.click(screen.getByRole('button', { name: 'Відкрити фото: Товар, фото 1' }))
		const photo = screen.getByRole('button', { name: 'Збільшити фото' })
		Object.defineProperty(photo, 'clientWidth', { value: 320 })
		const edge = photo.querySelector('img[src*="e.jpg"]')?.parentElement
		expect(edge).toHaveStyle({ opacity: '0.52' })
		const touch = (clientX: number) => ({
			touches: [{ clientX, clientY: 40 }],
			changedTouches: [{ clientX, clientY: 40 }]
		})
		fireEvent.touchStart(photo, touch(200))
		fireEvent.touchMove(photo, touch(40))
		expect(edge).toHaveStyle({ opacity: '0.26' })
		fireEvent.touchEnd(photo, { touches: [], changedTouches: [{ clientX: 40, clientY: 40 }] })
		const viewer = screen.getByRole('dialog')
		expect(viewer.querySelector('img[src*="e.jpg"]')?.parentElement).toHaveStyle({
			opacity: '0'
		})
	})
})
