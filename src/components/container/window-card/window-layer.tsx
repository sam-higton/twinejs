import classNames from 'classnames';
import * as React from 'react';
import './window-card.css';

export interface WindowLayerProps {
	className?: string;
}

/**
 * A container for `<WindowCard>`s. It fills its offset parent, and that's the
 * space that windows inside it can be moved around and snapped in. The layer
 * itself doesn't block interaction with what's underneath it.
 */
export const WindowLayer: React.FC<WindowLayerProps> = ({
	children,
	className
}) => <div className={classNames('window-layer', className)}>{children}</div>;
