import classNames from 'classnames';
import * as React from 'react';
import './window-card.css';

export interface WindowLayerProps {
	children?: React.ReactNode;
	className?: string;
}

/**
 * A container for `<WindowCard>`s. It fills its offset parent, and that's the
 * space that windows inside it can be moved around and snapped in. The layer
 * itself doesn't block interaction with what's underneath it.
 */
export const WindowLayer = React.forwardRef<HTMLDivElement, WindowLayerProps>(
	({children, className}, ref) => (
		<div className={classNames('window-layer', className)} ref={ref}>
			{children}
		</div>
	)
);

WindowLayer.displayName = 'WindowLayer';
