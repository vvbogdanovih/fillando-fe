'use client'

import { useEffect, useState } from 'react'
import type { MenuCategory } from './HomeCategoryMenu'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import type { StorefrontContent } from '@/app/admin/storefront/storefront.schema'
import { AuroraBackground } from './AuroraBackground'

export function PromoBanner({
	banner,
	categories
}: {
	banner: StorefrontContent['banner']
	categories: MenuCategory[]
}) {
	const [index, setIndex] = useState(0)
	const [paused, setPaused] = useState(false)
	const [focusedLink, setFocusedLink] = useState(false)
	const [reducedMotion, setReducedMotion] = useState(false)
	const count = categories.length
	const current = index < count ? index : 0
	const category = categories[current]
	const configured = !category || category.href === banner.button_href
	const title = configured ? banner.title : category.label
	const at = configured && banner.accent ? title.indexOf(banner.accent) : -1

	useEffect(() => {
		const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
		if (!media) return
		const sync = () => setReducedMotion(media.matches)
		sync()
		media.addEventListener('change', sync)
		return () => media.removeEventListener('change', sync)
	}, [])

	useEffect(() => {
		if (count < 2 || paused || focusedLink || reducedMotion) return
		const timer = window.setTimeout(() => setIndex((current + 1) % count), 5000)
		return () => window.clearTimeout(timer)
	}, [count, current, paused, focusedLink, reducedMotion])

	return (
		<section
			aria-label='Банер'
			className='relative isolate flex min-h-[280px] items-center overflow-hidden rounded-2xl bg-[#0b1220] bg-[image:radial-gradient(120%_90%_at_85%_10%,rgba(27,184,148,.45),transparent_55%),radial-gradient(80%_70%_at_70%_100%,rgba(24,144,219,.4),transparent_60%)] text-[#e8f1f6] md:min-h-[320px] lg:min-h-[360px]'
		>
			<AuroraBackground />
			<div
				aria-hidden
				className='pointer-events-none absolute inset-y-0 right-0 w-[72%] [mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,.08)_15%,rgba(0,0,0,.4)_36%,rgba(0,0,0,.82)_60%,black_85%)] max-lg:opacity-55'
			>
				{categories.map((item, i) => {
					if (
						!item.image ||
						(i !== current &&
							i !== (current + 1) % count &&
							i !== (current + count - 1) % count)
					)
						return null
					return (
						<Image
							key={item.href}
							src={item.image}
							alt=''
							fill
							sizes='(min-width: 1280px) 720px, 72vw'
							loading='eager'
							className={`object-cover object-right transition-opacity duration-700 ease-in-out motion-reduce:transition-none ${i === current ? 'opacity-100' : 'opacity-0'}`}
						/>
					)
				})}
			</div>
			<div className='relative w-[85%] px-6 pt-8 pb-16 md:px-9 lg:w-[53%]'>
				{banner.eyebrow && (
					<p className='mb-3 font-mono text-[11px] tracking-[0.14em] uppercase opacity-75'>
						{banner.eyebrow}
					</p>
				)}
				<div className='font-display grid grid-cols-[minmax(0,1fr)] text-2xl leading-tight font-bold tracking-tight text-balance md:text-[34px]'>
					{/* All titles share one grid cell so the tallest sets its height at this width. */}
					{categories.map(
						item =>
							item.href !== category?.href && (
								<span
									key={item.href}
									aria-hidden
									className='invisible col-start-1 row-start-1'
								>
									{item.href === banner.button_href ? banner.title : item.label}
								</span>
							)
					)}
					<h1
						key={category?.href}
						className='motion-safe:animate-in motion-safe:fade-in col-start-1 row-start-1 motion-safe:duration-500'
					>
						{at < 0 ? (
							title
						) : (
							<>
								{title.slice(0, at)}
								<span className='bg-linear-to-r from-[#19e6b3] to-[#1890db] bg-clip-text text-transparent'>
									{banner.accent}
								</span>
								{title.slice(at + banner.accent.length)}
							</>
						)}
					</h1>
				</div>
				{banner.text && <p className='mt-3 max-w-[42ch] opacity-85'>{banner.text}</p>}
				<Link
					href={category?.href ?? banner.button_href}
					onFocus={() => setFocusedLink(true)}
					onBlur={() => setFocusedLink(false)}
					className='bg-primary text-primary-foreground mt-5 inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold transition hover:brightness-105'
				>
					{configured ? banner.button_label : 'Переглянути категорію'}
					<ArrowRight className='size-4' aria-hidden />
				</Link>
			</div>
			{count > 1 && (
				<div className='absolute right-4 bottom-3 flex items-center rounded-full bg-[#101827]/45 px-1 text-white drop-shadow-sm backdrop-blur-md'>
					<button
						type='button'
						aria-label='Попередня категорія'
						onClick={() => setIndex((current + count - 1) % count)}
						className='grid size-9 cursor-pointer place-items-center rounded-full hover:bg-white/15'
					>
						<ChevronLeft size={18} />
					</button>
					<span className='px-1 text-xs tabular-nums text-shadow-sm'>
						{current + 1} / {count}
					</span>
					{!reducedMotion && (
						<button
							type='button'
							aria-label={paused ? 'Відновити ротацію' : 'Призупинити ротацію'}
							onClick={() => setPaused(!paused)}
							className='grid size-7 cursor-pointer place-items-center rounded-full hover:bg-white/15'
						>
							{paused ? <Play size={12} /> : <Pause size={12} />}
						</button>
					)}
					<button
						type='button'
						aria-label='Наступна категорія'
						onClick={() => setIndex((current + 1) % count)}
						className='grid size-9 cursor-pointer place-items-center rounded-full hover:bg-white/15'
					>
						<ChevronRight size={18} />
					</button>
				</div>
			)}
		</section>
	)
}
