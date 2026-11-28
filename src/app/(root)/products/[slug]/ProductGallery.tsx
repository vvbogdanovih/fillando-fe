'use client'

import Image from 'next/image'
import { Dialog } from 'radix-ui'
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react'
import styles from './ProductGallery.module.css'
import {
	useLayoutEffect,
	type CSSProperties,
	useRef,
	useState,
	type WheelEvent,
	type TouchEvent
} from 'react'
import { cn } from '@/common/utils/shad-cn.utils'

type Props = { images: string[]; name: string; badge: string | null; archived: boolean }
const initialView = { scale: 1, x: 0, y: 0 }
const control =
	'grid size-11 place-items-center rounded-full border border-border bg-background/95 text-foreground shadow-sm transition-colors hover:bg-muted'
const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n))

function cardPosition(slot: number) {
	const distance = Math.min(2, Math.abs(slot))
	const depth = Math.min(1, distance)
	return {
		transform: `translateX(${slot * 72}%) scale(${1 - depth * 0.26 - Math.max(0, distance - 1) * 0.12})`,
		filter: `blur(${distance * 3}px)`,
		opacity: 1 - depth * 0.48 - Math.max(0, distance - 1) * 0.52,
		zIndex: Math.round(20 - Math.abs(slot) * 8)
	}
}

function LightboxPhoto({
	src,
	neighbors,
	entry,
	alt,
	archived,
	step
}: {
	src: string
	neighbors: string[]
	entry: number
	alt: string
	archived: boolean
	step: (delta: number, progress?: number) => void
}) {
	const [view, setView] = useState(initialView)
	const gesture = useRef({ ...initialView, startX: 0, startY: 0, distance: 0 })
	const track = useRef<HTMLSpanElement>(null)
	const adjacent = useRef<(HTMLSpanElement | null)[]>([])
	const [drag, setDrag] = useState(0)
	const [touching, setTouching] = useState(false)
	const pinched = useRef(false)
	useLayoutEffect(() => {
		if (
			!entry ||
			!track.current?.animate ||
			window.matchMedia('(prefers-reduced-motion: reduce)').matches
		)
			return
		const timing = {
			duration: 300 + 320 * Math.abs(entry),
			easing: 'cubic-bezier(.28,.56,.22,1)'
		}
		const cards = [
			adjacent.current[0],
			adjacent.current[1],
			track.current,
			adjacent.current[2],
			adjacent.current[3]
		]
		const animations = cards.map((card, i) => {
			const slot = i - 2
			return card?.animate([cardPosition(slot + entry), cardPosition(slot)], timing)
		})
		return () => animations.forEach(animation => animation?.cancel())
	}, [entry])
	const moved = useRef(false)
	const pointer = useRef<{
		id: number
		startX: number
		startY: number
		x: number
		y: number
	} | null>(null)

	function pan(element: HTMLButtonElement, x: number, y: number) {
		setView({
			scale: view.scale,
			x: clamp(x, (element.clientWidth * (view.scale - 1)) / 2),
			y: clamp(y, (element.clientHeight * (view.scale - 1)) / 2)
		})
	}

	function finishPan(id: number) {
		if (pointer.current?.id !== id) return
		pointer.current = null
		setTouching(false)
	}

	function touches(event: TouchEvent<HTMLButtonElement>) {
		const [first, second = first] = Array.from(event.touches)
		const bounds = event.currentTarget.getBoundingClientRect()
		return {
			startX: (first.clientX + second.clientX) / 2 - bounds.left - bounds.width / 2,
			startY: (first.clientY + second.clientY) / 2 - bounds.top - bounds.height / 2,
			distance: Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY)
		}
	}

	return (
		<button
			type='button'
			aria-label={view.scale > 1 ? 'Зменшити фото' : 'Збільшити фото'}
			className={cn(
				'[container-type:size] absolute inset-0 isolate touch-none overflow-hidden',
				view.scale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
			)}
			onPointerDown={event => {
				if (event.pointerType === 'touch' || view.scale <= 1 || event.button !== 0) return
				moved.current = false
				pointer.current = {
					id: event.pointerId,
					startX: event.clientX,
					startY: event.clientY,
					x: view.x,
					y: view.y
				}
				event.currentTarget.setPointerCapture(event.pointerId)
				setTouching(true)
			}}
			onPointerMove={event => {
				const start = pointer.current
				if (!start || start.id !== event.pointerId) return
				const dx = event.clientX - start.startX
				const dy = event.clientY - start.startY
				if (!moved.current && Math.hypot(dx, dy) < 4) return
				moved.current = true
				pan(event.currentTarget, start.x + dx, start.y + dy)
			}}
			onPointerUp={event => finishPan(event.pointerId)}
			onPointerCancel={event => finishPan(event.pointerId)}
			onLostPointerCapture={event => finishPan(event.pointerId)}
			onWheel={event => {
				if (view.scale <= 1 || event.ctrlKey) return
				event.stopPropagation()
				const unit =
					event.deltaMode === 1
						? 16
						: event.deltaMode === 2
							? event.currentTarget.clientHeight
							: 1
				pan(event.currentTarget, view.x - event.deltaX * unit, view.y - event.deltaY * unit)
			}}
			onTouchStart={event => {
				setTouching(true)
				pinched.current = event.touches.length > 1
				if (pinched.current) setDrag(0)
				if (event.touches.length === 1) moved.current = false
				else moved.current = true
				gesture.current = { ...view, ...touches(event) }
			}}
			onTouchMove={event => {
				const point = touches(event)
				const start = gesture.current
				const dx = point.startX - start.startX
				const dy = point.startY - start.startY
				if (Math.hypot(dx, dy) > 8) moved.current = true
				const scale = start.distance
					? Math.min(4, Math.max(1, (start.scale * point.distance) / start.distance))
					: start.scale
				if (neighbors.length && !pinched.current && start.scale === 1) {
					setDrag(clamp(dx / (event.currentTarget.clientWidth || 1), 1))
					return
				}
				const ratio = scale / start.scale
				setView({
					scale,
					x: clamp(
						point.startX - (start.startX - start.x) * ratio,
						(event.currentTarget.clientWidth * (scale - 1)) / 2
					),
					y: clamp(
						point.startY - (start.startY - start.y) * ratio,
						(event.currentTarget.clientHeight * (scale - 1)) / 2
					)
				})
			}}
			onTouchEnd={event => {
				setTouching(event.touches.length > 0)
				setDrag(0)
				if (event.touches.length) {
					gesture.current = { ...view, ...touches(event) }
				} else if (
					neighbors.length &&
					view.scale === 1 &&
					!pinched.current &&
					moved.current
				) {
					const rect = event.currentTarget.getBoundingClientRect()
					const dx =
						event.changedTouches[0].clientX -
						rect.left -
						rect.width / 2 -
						gesture.current.startX
					const dy =
						event.changedTouches[0].clientY -
						rect.top -
						rect.height / 2 -
						gesture.current.startY
					if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy))
						step(dx < 0 ? 1 : -1, clamp(dx / (rect.width || 1), 1))
				}
			}}
			onTouchCancel={() => {
				setDrag(0)
				setTouching(false)
			}}
			onClick={event => {
				if (moved.current && event.detail) {
					moved.current = false
					return
				}
				const rect = event.currentTarget.getBoundingClientRect()
				const center = track.current?.getBoundingClientRect()
				if (
					event.detail &&
					neighbors.length &&
					view.scale === 1 &&
					center &&
					center.width > 0
				) {
					if (event.clientX < center.left || event.clientX > center.right) {
						step(event.clientX < center.left ? -1 : 1)
						return
					}
				}
				setView(
					view.scale > 1
						? initialView
						: {
								scale: 2,
								x: event.detail ? rect.left + rect.width / 2 - event.clientX : 0,
								y: event.detail ? rect.top + rect.height / 2 - event.clientY : 0
							}
				)
			}}
		>
			{neighbors.map((url, i) => (
				<span
					key={i}
					aria-hidden='true'
					ref={node => {
						adjacent.current[i] = node
					}}
					className={cn(styles.card, !touching && styles.settle)}
					style={{
						...cardPosition((i < 2 ? i - 2 : i - 1) + drag),
						...(view.scale > 1 && { opacity: 0 })
					}}
				>
					<Image
						src={url}
						fill
						sizes='100vw'
						loading='eager'
						alt=''
						className={cn('object-contain', archived && 'grayscale')}
					/>
				</span>
			))}
			<span
				ref={track}
				className={cn(
					styles.card,
					!touching && styles.settle,
					(!neighbors.length || view.scale > 1) && styles.expanded
				)}
				style={cardPosition(drag)}
			>
				<Image
					fill
					src={src}
					alt={alt}
					sizes='100vw'
					draggable={false}
					className={cn('object-contain', archived && 'grayscale')}
					style={{
						transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`
					}}
				/>
			</span>
		</button>
	)
}

export function ProductGallery({ images, name, badge, archived }: Props) {
	const [selected, select] = useState(0)
	const index = Math.min(selected, images.length - 1)
	const src = images[index]
	const many = images.length > 1
	const alt = `${name}, фото ${index + 1}`
	const start = useRef({ x: 0, y: 0 })
	const swiped = useRef(false)
	const wheel = useRef({ last: -Infinity, total: 0, advanced: false })
	const trigger = useRef<HTMLButtonElement>(null)
	const [origin, setOrigin] = useState<CSSProperties>({})
	const [previous, setPrevious] = useState<string>()
	const [loaded, setLoaded] = useState<string>()
	const [entry, setEntry] = useState(0)
	const step = (delta: number, progress = 0) => {
		setPrevious(src)
		setEntry(delta + progress)
		select(i => (Math.min(i, images.length - 1) + delta + images.length) % images.length)
	}
	function onWheel(event: WheelEvent<HTMLDivElement>) {
		if (!many || event.ctrlKey) return
		const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
		if (!delta) return
		const gesture = wheel.current
		const now = performance.now()
		if (now - gesture.last > 140 || Math.sign(delta) !== Math.sign(gesture.total)) {
			gesture.total = 0
			gesture.advanced = false
		}
		gesture.last = now
		const unit =
			event.deltaMode === 1
				? 16
				: event.deltaMode === 2
					? event.currentTarget.clientHeight
					: 1
		gesture.total += delta * unit
		if (!gesture.advanced && Math.abs(gesture.total) >= 36) {
			step(Math.sign(gesture.total))
			gesture.advanced = true
		}
	}

	return (
		<div className='flex min-w-0 items-start gap-3 lg:w-1/2'>
			{many && (
				<div className='hidden w-16 shrink-0 flex-col gap-2 overflow-y-auto lg:flex lg:max-h-96'>
					{images.map((url, i) => (
						<button
							key={i}
							aria-label={`Перейти до фото ${i + 1}`}
							aria-current={index === i}
							onClick={() => {
								if (i !== index) {
									setPrevious(src)
									select(i)
								}
							}}
							className={cn(
								'relative aspect-square w-full shrink-0 overflow-hidden rounded-lg border-2',
								index === i ? 'border-primary' : 'border-transparent'
							)}
						>
							<Image fill src={url} alt='' sizes='64px' className='object-contain' />
						</button>
					))}
				</div>
			)}
			<div className='bg-muted relative aspect-square min-w-0 flex-1 overflow-hidden rounded-xl'>
				{badge && (
					<span className='pointer-events-none absolute top-3 left-3 z-10 rounded-full bg-black/85 px-3 py-1 text-xs font-medium text-white'>
						{badge}
					</span>
				)}
				{src ? (
					<Dialog.Root
						onOpenChange={open => {
							const rect = trigger.current?.getBoundingClientRect()
							if (open) setEntry(0)
							if (rect)
								setOrigin({
									'--photo-x': `${rect.left + rect.width / 2}px`,
									'--photo-y': `${rect.top + rect.height / 2}px`,
									'--photo-width': `${rect.width}px`,
									'--photo-height': `${rect.height}px`
								} as CSSProperties)
						}}
					>
						<Dialog.Trigger asChild>
							<button
								ref={trigger}
								aria-label={`Відкрити фото: ${alt}`}
								className='absolute inset-0 cursor-zoom-in touch-pan-y'
								onTouchStart={e => {
									start.current = {
										x: e.touches[0].clientX,
										y: e.touches[0].clientY
									}
									swiped.current = false
								}}
								onTouchEnd={e => {
									const dx = e.changedTouches[0].clientX - start.current.x
									const dy = e.changedTouches[0].clientY - start.current.y
									if (many && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
										swiped.current = true
										step(dx < 0 ? 1 : -1)
									}
								}}
								onClick={e => {
									if (swiped.current && e.detail) {
										e.preventDefault()
										swiped.current = false
									}
								}}
							>
								<Image
									src={src}
									onLoad={() => setLoaded(src)}
									onError={() => setPrevious(undefined)}
									alt={alt}
									fill
									preload={index === 0}
									sizes='(min-width: 1024px) 50vw, 100vw'
									className={cn('object-contain', archived && 'grayscale')}
								/>
								{previous && previous !== src && (
									<span
										key={src}
										aria-hidden='true'
										className={cn(
											'bg-muted pointer-events-none absolute inset-0',
											loaded === src && styles.fadingPhoto
										)}
										onAnimationEnd={() => setPrevious(undefined)}
									>
										<Image
											src={previous}
											alt=''
											fill
											sizes='(min-width: 1024px) 50vw, 100vw'
											className={cn(
												'object-contain',
												archived && 'grayscale'
											)}
										/>
									</span>
								)}
								<Expand className='border-border bg-background/95 text-foreground absolute right-3 bottom-3 size-8 rounded-full border p-2' />
								{many && (
									<span className='border-border bg-background/95 text-foreground absolute bottom-3 left-3 rounded-full border px-2 py-1 text-xs lg:hidden'>
										{index + 1} / {images.length}
									</span>
								)}
							</button>
						</Dialog.Trigger>
						<Dialog.Portal>
							<Dialog.Overlay className='data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 fixed inset-0 z-[99] bg-black/35 data-[state=closed]:duration-270 data-[state=open]:duration-350 motion-reduce:animate-none' />
							<Dialog.Content
								aria-describedby={undefined}
								className={cn(
									styles.window,
									'bg-background border-border z-[100] overflow-hidden rounded-xl border shadow-2xl'
								)}
								style={origin}
								onWheel={onWheel}
								onKeyDown={e => {
									if (many && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
										e.preventDefault()
										step(e.key === 'ArrowLeft' ? -1 : 1)
									}
								}}
							>
								<Dialog.Title className='sr-only'>{name}</Dialog.Title>
								<LightboxPhoto
									key={index}
									entry={entry}
									neighbors={
										many
											? [-2, -1, 1, 2].map(
													offset =>
														images[
															(index + images.length + offset) %
																images.length
														]
												)
											: []
									}
									src={src}
									alt={alt}
									archived={archived}
									step={step}
								/>
								<div className={styles.controls}>
									<Dialog.Close
										className={cn(control, 'absolute top-4 right-4')}
										aria-label='Закрити перегляд'
									>
										<X />
									</Dialog.Close>
									{many && (
										<>
											<span
												aria-live='polite'
												className='border-border bg-background/95 text-foreground absolute top-5 left-4 rounded-full border px-3 py-1'
											>
												{index + 1} / {images.length}
											</span>
											<button
												className={cn(
													control,
													'absolute top-1/2 left-3 -translate-y-1/2'
												)}
												aria-label='Попереднє фото'
												onClick={() => step(-1)}
											>
												<ChevronLeft />
											</button>
											<button
												className={cn(
													control,
													'absolute top-1/2 right-3 -translate-y-1/2'
												)}
												aria-label='Наступне фото'
												onClick={() => step(1)}
											>
												<ChevronRight />
											</button>
										</>
									)}
								</div>
							</Dialog.Content>
						</Dialog.Portal>
					</Dialog.Root>
				) : (
					<span className='text-muted-foreground absolute inset-0 grid place-items-center text-sm'>
						Немає фото
					</span>
				)}
			</div>
		</div>
	)
}
