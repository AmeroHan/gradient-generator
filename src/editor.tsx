import { useState, useRef, useEffect, useCallback, type Dispatch, type SetStateAction } from 'react'

export interface InterpolationCurve {
	x1: number
	y1: number
	x2: number
	y2: number
}
type CoordinateKey = keyof InterpolationCurve

export function BezierEditor({
	points,
	onPointsChange: setPoints,
}: {
	points: InterpolationCurve
	onPointsChange: Dispatch<SetStateAction<InterpolationCurve>>
}) {
	const [extraSpaceTop, setExtraSpaceTop] = useState(false)
	const [extraSpaceBottom, setExtraSpaceBottom] = useState(false)
	const [activeHandle, setActiveHandle] = useState<'p1' | 'p2' | null>(null)

	const svgRef = useRef<SVGSVGElement>(null)

	// 画布尺寸和边距设置
	const CANVAS_SIZE = 300
	const PADDING = 80 // 留出空间给溢出的控制点
	const VIEW_BOX = `-${PADDING} -${PADDING} ${CANVAS_SIZE + PADDING * 2} ${CANVAS_SIZE + PADDING * 2}`

	// 逻辑坐标 (0~1) 到 SVG 像素坐标的转换
	const toSvgCoords = (x: number, y: number) => ({
		cx: x * CANVAS_SIZE,
		cy: (1 - y) * CANVAS_SIZE,
	})

	const p1 = toSvgCoords(points.x1, points.y1)
	const p2 = toSvgCoords(points.x2, points.y2)

	// 处理拖拽
	const handlePointerMove = (e: PointerEvent) => {
		if (!activeHandle || !svgRef.current) return

		const svgRect = svgRef.current.getBoundingClientRect()
		// 获取相对 SVG 画布的坐标，并考虑 viewBox 的偏移
		const scaleX = (CANVAS_SIZE + PADDING * 2) / svgRect.width
		const scaleY = (CANVAS_SIZE + PADDING * 2) / svgRect.height

		const mouseX = (e.clientX - svgRect.left) * scaleX - PADDING
		const mouseY = (e.clientY - svgRect.top) * scaleY - PADDING

		// 转换回逻辑坐标 (0~1)
		let newX = mouseX / CANVAS_SIZE
		let newY = 1 - mouseY / CANVAS_SIZE

		// CSS cubic-bezier 的 X 值必须限制在 0 和 1 之间
		newX = Math.max(0, Math.min(1, newX))
		// Y 值如果不允许溢出，也限制在 0 和 1 之间
		if (!extraSpaceTop && newY > 1) newY = 1
		if (!extraSpaceBottom && newY < 0) newY = 0

		setPoints((prev) => ({
			...prev,
			[`x${activeHandle === 'p1' ? '1' : '2'}`]: parseFloat(newX.toFixed(3)),
			[`y${activeHandle === 'p1' ? '1' : '2'}`]: parseFloat(newY.toFixed(3)),
		}))
	}

	const handlePointerUp = useCallback(() => setActiveHandle(null), [])

	useEffect(() => {
		if (activeHandle) {
			window.addEventListener('pointermove', handlePointerMove)
			window.addEventListener('pointerup', handlePointerUp)
		}
		return () => {
			window.removeEventListener('pointermove', handlePointerMove)
			window.removeEventListener('pointerup', handlePointerUp)
		}
	}, [activeHandle, handlePointerMove, handlePointerUp])

	// 生成网格线
	const renderGrid = () => {
		const lines = []
		for (let i = 0; i <= 10; i++) {
			const pos = (i / 10) * CANVAS_SIZE
			lines.push(
				<line
					key={`v${i}`}
					x1={pos}
					y1={0}
					x2={pos}
					y2={CANVAS_SIZE}
					stroke="#333"
					strokeWidth="1"
				/>,
			)
			lines.push(
				<line
					key={`h${i}`}
					x1={0}
					y1={pos}
					x2={CANVAS_SIZE}
					y2={pos}
					stroke="#333"
					strokeWidth="1"
				/>,
			)
		}
		return lines
	}

	const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>, key: CoordinateKey) => {
		let val = parseFloat(e.target.value)
		if (isNaN(val)) return
		if (key === 'x1' || key === 'x2') val = Math.max(0, Math.min(1, val))
		setPoints((prev) => ({ ...prev, [key]: val }))
	}

	return (
		<div className="flex flex-col items-center bg-[#0d0d12] p-8 rounded-2xl shadow-2xl w-100 border border-gray-800 select-none text-gray-300 font-sans">
			<div className="w-full mb-6 text-xs tracking-widest text-gray-500 font-semibold">
				CUSTOMIZE
			</div>

			{/* SVG 绘图区 */}
			<div className="relative w-full aspect-square bg-[#13131a] rounded-lg overflow-hidden border border-gray-800 touch-none">
				<svg ref={svgRef} viewBox={VIEW_BOX} className="w-full h-full overflow-visible">
					{/* 发光滤镜 */}
					<defs>
						<filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
							<feGaussianBlur stdDeviation="15" result="blur" />
							<feComposite in="SourceGraphic" in2="blur" operator="over" />
						</filter>
						<linearGradient id="curveGradient" x1="0%" y1="100%" x2="100%" y2="0%">
							<stop offset="0%" stopColor="#7c3aed" /> {/* 紫色 */}
							<stop offset="50%" stopColor="#3b82f6" /> {/* 蓝色 */}
							<stop offset="100%" stopColor="#6ee7b7" /> {/* 绿色 */}
						</linearGradient>
					</defs>

					{/* 背景网格 */}
					{renderGrid()}

					{/* 边界框 */}
					<rect
						x={0}
						y={0}
						width={CANVAS_SIZE}
						height={CANVAS_SIZE}
						fill="none"
						stroke="#555"
						strokeWidth="1"
					/>

					{/* 发光底层路径 (仅用于增加发光效果) */}
					<path
						d={`M 0,${CANVAS_SIZE} C ${p1.cx},${p1.cy} ${p2.cx},${p2.cy} ${CANVAS_SIZE},0`}
						fill="none"
						stroke="url(#curveGradient)"
						strokeWidth="12"
						opacity="0.3"
						filter="url(#glow)"
					/>

					{/* 主贝塞尔曲线 */}
					<path
						d={`M 0,${CANVAS_SIZE} C ${p1.cx},${p1.cy} ${p2.cx},${p2.cy} ${CANVAS_SIZE},0`}
						fill="none"
						stroke="url(#curveGradient)"
						strokeWidth="4"
						strokeLinecap="round"
					/>

					{/* 控制手柄连线 */}
					<line x1={0} y1={CANVAS_SIZE} x2={p1.cx} y2={p1.cy} stroke="#7c3aed" strokeWidth="2" />
					<line x1={CANVAS_SIZE} y1={0} x2={p2.cx} y2={p2.cy} stroke="#6ee7b7" strokeWidth="2" />

					{/* 控制点 1 (紫色) */}
					<circle
						cx={p1.cx}
						cy={p1.cy}
						r="8"
						fill="#13131a"
						stroke="#7c3aed"
						strokeWidth="4"
						className="cursor-pointer hover:stroke-[5px]"
						onPointerDown={(e) => {
							e.stopPropagation()
							setActiveHandle('p1')
						}}
					/>

					{/* 控制点 2 (绿色) */}
					<circle
						cx={p2.cx}
						cy={p2.cy}
						r="8"
						fill="#13131a"
						stroke="#6ee7b7"
						strokeWidth="4"
						className="cursor-pointer hover:stroke-[5px]"
						onPointerDown={(e) => {
							e.stopPropagation()
							setActiveHandle('p2')
						}}
					/>
				</svg>
			</div>

			{/* 控制面板 */}
			<div className="w-full mt-6 space-y-4">
				{/* Toggle 开关 */}
				<div className="flex justify-between items-center text-sm">
					<span>Extra Space Top</span>
					<button
						className={`w-10 h-5 rounded-full relative transition-colors ${extraSpaceTop ? 'bg-indigo-500' : 'bg-gray-700'}`}
						onClick={() => setExtraSpaceTop(!extraSpaceTop)}
					>
						<div
							className={`w-3.5 h-3.5 bg-gray-300 rounded-full absolute top-0.75 transition-all ${extraSpaceTop ? 'left-5' : 'left-1.5'}`}
						/>
					</button>
				</div>
				<div className="flex justify-between items-center text-sm">
					<span>Extra Space Bottom</span>
					<button
						className={`w-10 h-5 rounded-full relative transition-colors ${extraSpaceBottom ? 'bg-indigo-500' : 'bg-gray-700'}`}
						onClick={() => setExtraSpaceBottom(!extraSpaceBottom)}
					>
						<div
							className={`w-3.5 h-3.5 bg-gray-300 rounded-full absolute top-0.75 transition-all ${extraSpaceBottom ? 'left-5' : 'left-1.5'}`}
						/>
					</button>
				</div>

				{/* 数值滑块区 */}
				<div className="space-y-3 pt-4 border-t border-gray-800">
					{(['x1', 'y1', 'x2', 'y2'] as const).map((key) => (
						<div key={key} className="flex items-center gap-4 text-sm">
							<span className="w-6 text-gray-500 uppercase">{key}</span>
							<input
								type="range"
								min={key.startsWith('x') ? 0 : extraSpaceBottom ? -1 : 0}
								max={key.startsWith('x') ? 1 : extraSpaceTop ? 2 : 1}
								step="0.001"
								value={points[key]}
								onChange={(e) => handleInputChange(e, key)}
								className="flex-1 accent-indigo-500 h-1.5 bg-gray-800 rounded-lg appearance-none"
							/>
							<input
								type="number"
								step="0.001"
								value={points[key]}
								onChange={(e) => handleInputChange(e, key)}
								className="w-16 bg-transparent border border-gray-700 rounded p-1 text-center focus:border-indigo-500 outline-none"
							/>
						</div>
					))}
				</div>
			</div>
		</div>
	)
}
