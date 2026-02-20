import { useState } from 'react'
import './App.css'
import { BezierEditor, type InterpolationCurve } from './editor'
import { Viewer } from './viewer'

function App() {
	const [curve, setCurve] = useState<InterpolationCurve>({ x1: 0.36, y1: 0, x2: 0.64, y2: 1 })
	return (
		<>
			<div className="flex gap-4">
				<BezierEditor points={curve} onPointsChange={setCurve} />
				<Viewer curve={curve} />
			</div>
		</>
	)
}

export default App
