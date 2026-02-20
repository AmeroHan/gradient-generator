import { useEffect, useRef } from 'react'
import type { InterpolationCurve } from './editor'

/** r, g, b, a 都是 0 ~ 1 */
type RGBA = [r: number, g: number, b: number, a: number]
type ColorGetter = (x: number, y: number, width: number, height: number) => RGBA

/**
 * 贝塞尔曲线缓动函数生成器
 * 接收控制点参数，返回一个接收时间进度 x 的插值函数
 */
function createBezierEasing(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
	// 1. 如果是线性动画，直接返回
	if (x1 === y1 && x2 === y2) {
		return (x: number) => x
	}

	// 2. 预计算多项式系数，提升高频调用时的性能
	const cx = 3.0 * x1
	const bx = 3.0 * (x2 - x1) - cx
	const ax = 1.0 - cx - bx

	const cy = 3.0 * y1
	const by = 3.0 * (y2 - y1) - cy
	const ay = 1.0 - cy - by

	// 计算给定 t 时的 X 值: x(t) = ((ax * t + bx) * t + cx) * t
	function sampleCurveX(t: number): number {
		return ((ax * t + bx) * t + cx) * t
	}

	// 计算给定 t 时的 Y 值 (最终我们想要的结果)
	function sampleCurveY(t: number): number {
		return ((ay * t + by) * t + cy) * t
	}

	// 计算 X 曲线在 t 点的导数 (用于牛顿迭代法求切线斜率)
	function sampleCurveDerivativeX(t: number): number {
		return (3.0 * ax * t + 2.0 * bx) * t + cx
	}

	// 核心逻辑：已知 x，求解对应的参数 t
	function solveCurveX(x: number): number {
		let t2 = x // 初始猜测值：通常 t 和 x 的值比较接近

		// 阶段一：尝试 8 次牛顿迭代法 (速度快)
		for (let i = 0; i < 8; i++) {
			const x2 = sampleCurveX(t2) - x
			if (Math.abs(x2) < 0.001) {
				return t2 // 精度达标，直接返回
			}
			const d2 = sampleCurveDerivativeX(t2)
			if (Math.abs(d2) < 1e-6) {
				break // 导数接近 0，切线平行于 x 轴，牛顿法失效，跳出
			}
			t2 = t2 - x2 / d2
		}

		// 阶段二：如果牛顿法失败或精度不够，退化为二分查找法 (保证绝对收敛)
		let t0 = 0.0
		let t1 = 1.0
		t2 = x // 重置猜测值

		while (t0 < t1) {
			const x2 = sampleCurveX(t2)
			if (Math.abs(x2 - x) < 0.001) {
				return t2
			}
			if (x > x2) {
				t0 = t2 // t 值偏小，收缩左边界
			} else {
				t1 = t2 // t 值偏大，收缩右边界
			}
			t2 = (t1 - t0) * 0.5 + t0
		}

		return t2 // 查找失败时返回最后的近似值
	}

	// 3. 返回最终的缓动函数
	return function bezierEasing(x: number): number {
		// 处理边界情况
		if (x <= 0) return 0
		if (x >= 1) return 1

		// 先求 t，再求 y
		const t = solveCurveX(x)
		return sampleCurveY(t)
	}
}

/**
 * 生成一张带有噪点的渐变图片
 * @param width 图片宽度（像素）
 * @param height 图片高度（像素）
 * @param getColor 颜色函数，接收当前像素坐标 (x, y)，返回 [R, G, B, A]（每个分量 0-255）
 * @returns HTMLCanvasElement 包含生成的图片
 */
function createGradientImage(
	canvas: HTMLCanvasElement,
	width: number,
	height: number,
	getColor: ColorGetter,
) {
	canvas.width = width
	canvas.height = height
	const ctx = canvas.getContext('2d')!
	const imageData = ctx.createImageData(width, height)
	const data = imageData.data

	// 遍历每个像素
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			// 获取基础颜色
			let [r, g, b, a] = getColor(x, y, width, height)

			// 将数值钳位到 [0, 255] 并取整
			r = Math.max(0, Math.min(255, Math.round(r * 255)))
			g = Math.max(0, Math.min(255, Math.round(g * 255)))
			b = Math.max(0, Math.min(255, Math.round(b * 255)))
			a = Math.max(0, Math.min(255, Math.round(a * 255)))

			// 写入 ImageData
			const index = (y * width + x) * 4
			data[index] = r
			data[index + 1] = g
			data[index + 2] = b
			data[index + 3] = a
		}
	}

	// 将像素数据绘制到 canvas
	ctx.putImageData(imageData, 0, 0)
}

/**
 * @param mean 均值
 * @param stdev 标准差
 * @returns 服从高斯分布的随机数
 */
function gaussianRandom(mean = 0, stdev = 1) {
	const u = 1 - Math.random() // [0, 1)
	const v = Math.random()
	const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v)
	return z * stdev + mean
}

export function Viewer({
	imageWidth = 3840,
	imageHeight = 2160,
	curve,
}: {
	imageWidth?: number
	imageHeight?: number
	curve: InterpolationCurve
}) {
	const timeoutRef = useRef<number | null>(null)
	const canvasRef = useRef<HTMLCanvasElement>(null)
	const downloadImage = () => {
		const canvas = canvasRef.current
		if (!canvas) {
			throw new Error('Canvas is not available')
		}
		canvas.toBlob((blob) => {
			if (blob === null) {
				throw new Error('Failed to create blob from canvas')
			}
			const url = URL.createObjectURL(blob)
			const link = document.createElement('a')
			link.href = url
			link.download = 'gradient.png'
			link.click()
			URL.revokeObjectURL(url)
		})
	}

	useEffect(() => {
		if (timeoutRef.current) {
			clearTimeout(timeoutRef.current)
		}

		// 防抖
		timeoutRef.current = window.setTimeout(() => {
			timeoutRef.current = null

			if (!canvasRef.current) return

			const easingFunction = createBezierEasing(curve.x1, curve.y1, curve.x2, curve.y2)

			const myGradient: ColorGetter = (_x, y, _w, h) => {
				const progress = y / h
				const originalAlpha = easingFunction(progress)
				// 添加噪点（打破色带的关键）
				const alpha = originalAlpha + gaussianRandom(0, 0.01 * progress)
				return [0, 0, 0, alpha]
			}

			createGradientImage(canvasRef.current, imageWidth, imageHeight, myGradient)
		}, 200)
	}, [curve])

	return (
		<div>
			<canvas ref={canvasRef} width={imageWidth} height={imageHeight} className="w-full! h-auto" />
			<button type="button" className="mt-4" onClick={downloadImage}>
				下载图片
			</button>
		</div>
	)
}
