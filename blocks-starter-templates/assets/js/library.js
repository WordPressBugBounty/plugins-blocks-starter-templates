( function ( wp ) {
	'use strict';

	if ( ! wp || ! wp.element || ! wp.data || ! wp.blocks ) {
		return;
	}

	const registerPlugin = wp.plugins && wp.plugins.registerPlugin;
	const { createElement: el, Fragment, useState, useEffect, useRef, useMemo, useCallback, createPortal } = wp.element;
	const { Button, Spinner } = wp.components;
	const { __, _n, sprintf } = wp.i18n;
	const { select, dispatch } = wp.data;
	const { createBlock, getBlockType } = wp.blocks;
	const apiFetch = wp.apiFetch;
	const cleanForSlug = wp.url.cleanForSlug;
	const PluginMoreMenuItem = ( wp.editor && wp.editor.PluginMoreMenuItem ) || ( wp.editPost && wp.editPost.PluginMoreMenuItem );

	
	const SCHEMA = 'blocks-starter-templates/v1';
	const config = window.bstData || {};
	const pluginName = config.pluginName || 'Starter Templates';
	// Blocks Starter Templates > Templates admin page: only templates; "Import" creates a new post or page (see CreateDialog).
	const PAGE = !! config.adminPage;

	/* ------------------------------------------------------------------ */
	/* Helpers                                                            */
	/* ------------------------------------------------------------------ */

	// A "Contact support" link of the last error (PRO: the template library could not be reached).
	var lastSupport = null;

	function errorMessage( error ) {
		var message = error && typeof error.message === 'string' && error.message
			? error.message
			: __( 'Something went wrong. Please try again.', 'blocks-starter-templates' );
		var url = error && error.data && typeof error.data.support === 'string' ? error.data.support : '';
		lastSupport = /^https:\/\//.test( url ) ? { message: message, url: url } : null;
		return message;
	}

	/** The error box of the window, with the support link when the error has one. */
	function errorBox( message ) {
		if ( ! message ) {
			return null;
		}
		var support = lastSupport && lastSupport.message === message ? lastSupport.url : '';
		return el(
			'div',
			{ className: 'bst-error', role: 'alert' },
			message,
			support
				? el(
						'p',
						{ className: 'bst-error__support' },
						el( 'a', { href: support, target: '_blank', rel: 'noopener noreferrer', className: 'bst-btn bst-btn--secondary' }, __( 'Contact support', 'blocks-starter-templates' ) )
				  )
				: null
		);
	}

	function notice( type, message ) {
		if ( PAGE ) {
			return; // No notices store outside the editor.
		}
		dispatch( 'core/notices' ).createNotice( type, message, { type: 'snackbar', isDismissible: true } );
	}

	function icon( path ) {
		return el(
			'svg',
			{ width: 24, height: 24, viewBox: '0 0 24 24', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': 'true', focusable: 'false' },
			el( 'path', { d: path } )
		);
	}

	// The Starter Templates mark without its background: four tiles for the header button.
	const brandIcon = el(
		'svg',
		{ className: 'bst-header-button__icon', width: 18, height: 18, viewBox: '9 9 22 22', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': 'true', focusable: 'false' },
		el( 'rect', { x: 9, y: 9, width: 10, height: 13, rx: 2.5, fill: 'currentColor' } ),
		el( 'rect', { x: 21, y: 9, width: 10, height: 7, rx: 2.5, fill: 'currentColor', opacity: 0.7 } ),
		el( 'rect', { x: 21, y: 18, width: 10, height: 13, rx: 2.5, fill: 'currentColor' } ),
		el( 'rect', { x: 9, y: 24, width: 10, height: 7, rx: 2.5, fill: 'currentColor', opacity: 0.7 } )
	);

	const downloadIcon = icon( 'M18 11.3l-1-1.1-4 4V3h-1.5v11.3L7 10.2l-1 1.1 6.2 5.8 5.8-5.8zm.5 3.7v3.5h-13V15H4v5h16v-5h-1.5z' );
	const uploadIcon = icon( 'M18.5 15v3.5H13V20h5.5a1.5 1.5 0 0 0 1.5-1.5V15h-1.5zM16 8l-4-4-4 4 1.1 1.1 2.1-2.2V16h1.5V6.9l2.2 2.2L16 8zM5.5 18.5V15H4v3.5A1.5 1.5 0 0 0 5.5 20H11v-1.5H5.5z' );
	const closeIcon = icon( 'M13 11.8l6.1-6.3-1-1-6.1 6.2-6.1-6.2-1 1 6.1 6.3-6.5 6.7 1 1 6.5-6.6 6.5 6.6 1-1z' );

	/* ------------------------------------------------------------------ */
	/* Export as JSON                                                     */
	/* ------------------------------------------------------------------ */

	function stripBlocks( blocks ) {
		return ( blocks || [] ).map( function ( block ) {
			return {
				name: block.name,
				// JSON round-trip drops functions / undefined and converts rich-text objects to strings.
				attributes: JSON.parse( JSON.stringify( block.attributes || {} ) ),
				innerBlocks: stripBlocks( block.innerBlocks ),
			};
		} );
	}

	function exportAsJson() {
		const blocks = select( 'core/block-editor' ).getBlocks();

		if ( ! blocks.length ) {
			notice( 'error', __( 'There is nothing to export. Add some blocks first.', 'blocks-starter-templates' ) );
			return;
		}

		const title = select( 'core/editor' ).getEditedPostAttribute( 'title' ) || '';
		const payload = {
			schema: SCHEMA,
			title: title,
			blocks: stripBlocks( blocks ),
		};

		// Slugs of the chosen products and categories, so an import on another site finds the same items.
		apiFetch( { path: '/bst/v1/refs', method: 'POST', data: { blocks: payload.blocks } } )
			.then( function ( refs ) {
				if ( refs && typeof refs === 'object' && Object.keys( refs ).length ) {
					payload.refs = refs;
				}
			} )
			.catch( function () {} ) // The file is still useful without them.
			.then( function () {
				download( payload, title );
			} );
	}

	/** Export as ZIP: the JSON with the images of the page, so it can be imported on a site without internet access. */
	function exportAsZip() {
		const blocks = select( 'core/block-editor' ).getBlocks();

		if ( ! blocks.length ) {
			notice( 'error', __( 'There is nothing to export. Add some blocks first.', 'blocks-starter-templates' ) );
			return;
		}

		const title = select( 'core/editor' ).getEditedPostAttribute( 'title' ) || '';
		notice( 'info', __( 'Preparing the ZIP file with the images…', 'blocks-starter-templates' ) );

		apiFetch( { path: '/bst/v1/export-zip', method: 'POST', data: { title: title, blocks: stripBlocks( blocks ) } } )
			.then( function ( result ) {
				const binary = window.atob( ( result && result.zip ) || '' );
				const bytes = new Uint8Array( binary.length );
				for ( let i = 0; i < binary.length; i++ ) {
					bytes[ i ] = binary.charCodeAt( i );
				}
				saveFile( new Blob( [ bytes ], { type: 'application/zip' } ), ( cleanForSlug( title ) || 'template' ) + '.zip' );
				notice(
					'success',
					sprintf( /* translators: %d: number of images. */ _n( 'Page exported as ZIP with %d image.', 'Page exported as ZIP with %d images.', result.images || 0, 'blocks-starter-templates' ), result.images || 0 )
				);
			} )
			.catch( function ( e ) {
				notice( 'error', errorMessage( e ) );
			} );
	}

	function saveFile( blob, name ) {
		const url = URL.createObjectURL( blob );
		const link = document.createElement( 'a' );
		link.href = url;
		link.download = name;
		document.body.appendChild( link );
		link.click();
		link.remove();
		setTimeout( function () {
			URL.revokeObjectURL( url );
		}, 1000 );
	}

	function download( payload, title ) {
		saveFile( new Blob( [ JSON.stringify( payload, null, 2 ) ], { type: 'application/json' } ), ( cleanForSlug( title ) || 'template' ) + '.json' );

		notice( 'success', __( 'Page exported as JSON.', 'blocks-starter-templates' ) );
	}

	/* ------------------------------------------------------------------ */
	/* Import                                                             */
	/* ------------------------------------------------------------------ */

	/** Blocks of an imported file: the block list, or the block markup of a Blocks Starter Templates 1.x export. */
	function fileBlocks( result ) {
		if ( result && typeof result.markup === 'string' && result.markup ) {
			return wp.blocks.parse( result.markup ).filter( function ( block ) {
				return block && block.name;
			} );
		}
		return toBlocks( result && result.blocks );
	}

	function toBlocks( list ) {
		const result = [];
		( Array.isArray( list ) ? list : [] ).forEach( function ( item ) {
			if ( ! item || typeof item.name !== 'string' || ! getBlockType( item.name ) ) {
				return;
			}
			const attributes = item.attributes && ! Array.isArray( item.attributes ) ? item.attributes : {};
			result.push( createBlock( item.name, attributes, toBlocks( item.innerBlocks ) ) );
		} );
		return result;
	}

	/**
	 * Sends a template file (JSON, or ZIP with images) to the site. With "keep" the site stores the result for the
	 * editor and answers with a token (Blocks Starter Templates > Templates Import page).
	 */
	function uploadTemplateFile( file, keep, postId ) {
		const body = new window.FormData();
		body.append( 'file', file );
		if ( keep ) {
			body.append( 'keep', '1' );
		}
		if ( postId ) {
			body.append( 'post_id', String( postId ) );
		}
		return apiFetch( { path: '/bst/v1/import-file', method: 'POST', body: body } );
	}

	/**
	 * Puts blocks into the editor. Returns false when the user cancels.
	 */
	function applyBlocks( blocks, title ) {
		const existing = select( 'core/block-editor' ).getBlocks();
		const isEmpty =
			existing.length === 0 ||
			( existing.length === 1 && typeof wp.blocks.isUnmodifiedDefaultBlock === 'function' && wp.blocks.isUnmodifiedDefaultBlock( existing[ 0 ] ) );

		if ( ! isEmpty && ! window.confirm( __( 'This will replace the current content of the page. Continue?', 'blocks-starter-templates' ) ) ) {
			return false;
		}

		if ( existing.length ) {
			dispatch( 'core/block-editor' ).replaceBlocks(
				existing.map( function ( block ) {
					return block.clientId;
				} ),
				blocks
			);
		} else {
			dispatch( 'core/block-editor' ).insertBlocks( blocks );
		}

		if ( title && ! select( 'core/editor' ).getEditedPostAttribute( 'title' ) ) {
			dispatch( 'core/editor' ).editPost( { title: title } );
		}

		return true;
	}

	/* ------------------------------------------------------------------ */
	/* Pop-up                                                             */
	/* ------------------------------------------------------------------ */

	const REOPEN_KEY = 'bstReopen';
	const caps = config.caps || {};

	// Previews shown from the assets server, kept on this site in one request a moment later.
	const keepQueue = {};
	let keepTimer = 0;

	function keepPreview( key ) {
		keepQueue[ key ] = true;
		if ( keepTimer ) {
			return;
		}
		keepTimer = setTimeout( function () {
			const keys = Object.keys( keepQueue );
			keys.forEach( function ( item ) {
				delete keepQueue[ item ];
			} );
			keepTimer = 0;
			apiFetch( { path: '/bst/v1/preview-cache', method: 'POST', data: { keys: keys } } ).catch( function () {} );
		}, 2000 );
	}

	/**
	 * Image that gets its address only when it comes near the visible part of the window (200 px ahead), so
	 * the previews are not all downloaded at once. The browser's own lazy loading starts far too early inside
	 * the scrolling window. A preview from the assets server ("set": 300/600 px, blurred placeholder, aspect
	 * ratio) shows its placeholder at once and asks this site to keep a copy after it was loaded.
	 */
	function LazyImg( props ) {
		const set = props.set && props.set.src ? props.set : null;
		const ref = useRef( null );
		const [ visible, setVisible ] = useState( ! ( 'IntersectionObserver' in window ) );
		const [ loaded, setLoaded ] = useState( false );

		useEffect(
			function () {
				if ( visible || ! ref.current ) {
					return;
				}
				const observer = new window.IntersectionObserver(
					function ( entries ) {
						if ( entries.some( function ( entry ) {
							return entry.isIntersecting;
						} ) ) {
							setVisible( true );
							observer.disconnect();
						}
					},
					{ rootMargin: '200px 0px' }
				);
				observer.observe( ref.current );
				return function () {
					observer.disconnect();
				};
			},
			[ visible ]
		);

		const style = {};
		if ( set && set.ratio ) {
			style.aspectRatio = set.ratio;
		}
		if ( set && set.lqip && ! loaded ) {
			style.backgroundImage = 'url(' + set.lqip + ')';
			style.backgroundSize = 'cover';
			style.backgroundPosition = 'center top';
		}

		return el( 'img', {
			ref: ref,
			src: visible ? ( set ? set.src : props.src ) : undefined,
			srcSet: visible && set && set.srcset ? set.srcset : undefined,
			sizes: set && set.srcset ? props.sizes || '300px' : undefined,
			alt: props.alt || '',
			decoding: 'async',
			style: style,
			className: ( props.className || '' ) + ( visible ? '' : ' is-lazy' ) + ( set && set.ratio ? ' has-ratio' : '' ),
			onLoad: function () {
				setLoaded( true );
				if ( set && set.remote && set.key ) {
					keepPreview( set.key );
				}
			},
		} );
	}

	/** Labels of the button shown instead of "Import" for PRO items without an active license. */
	function licenseLabel( type ) {
		return {
			buy: __( 'Buy PRO', 'blocks-starter-templates' ),
			activate: __( 'Activate License', 'blocks-starter-templates' ),
			renew: __( 'Renew License', 'blocks-starter-templates' ),
		}[ type ] || __( 'Buy PRO', 'blocks-starter-templates' );
	}

	/** "Buy PRO" / "Activate License" / "Renew License" link for a locked PRO item. */
	function licenseButton( action, extraClass ) {
		return el(
			'a',
			{
				className: 'bst-btn bst-btn--primary bst-btn--' + action.type + ( extraClass || '' ),
				href: action.url || '#',
				target: '_blank',
				rel: 'noopener noreferrer',
			},
			licenseLabel( action.type )
		);
	}

	function proBadge() {
		return el( 'span', { className: 'bst-badge bst-badge--pro' }, __( 'PRO', 'blocks-starter-templates' ) );
	}

	// Added to the library in the last 30 days.
	function newBadge() {
		return el( 'span', { className: 'bst-badge bst-badge--new' }, __( 'New', 'blocks-starter-templates' ) );
	}

	/** Small pictures of the subpages under the card image; a click opens the template on that page. */
	function subpages( template, onOpen ) {
		const list = Array.isArray( template.pages ) ? template.pages.slice( 1 ) : [];
		if ( ! list.length ) {
			return null;
		}

		const shown = list.length > 4 ? list.slice( 0, 4 ) : list;
		const more = list.length - 3; // The 4th tile carries "+N" when there are more than 4 subpages.

		return el(
			'div',
			{ className: 'bst-card__subpages' },
			shown.map( function ( page, index ) {
				const isMore = list.length > 4 && 3 === index;
				return el(
					'button',
					{
						key: page.key,
						type: 'button',
						className: 'bst-card__subpage' + ( isMore ? ' is-more' : '' ),
						title: isMore ? sprintf( /* translators: %d: number of other pages. */ _n( '%d more page', '%d more pages', more, 'blocks-starter-templates' ), more ) : page.name,
						'aria-label': isMore
							? sprintf( /* translators: 1: template name, 2: number of other pages. */ __( '%1$s: %2$d more pages', 'blocks-starter-templates' ), template.name, more )
							: sprintf( /* translators: 1: template name, 2: page name. */ __( '%1$s: page %2$s', 'blocks-starter-templates' ), template.name, page.name ),
						onClick: function () {
							onOpen( template, page.key );
						},
					},
					page.image ? el( LazyImg, { src: page.image, set: page.imageSet } ) : null,
					isMore ? el( 'span', { className: 'bst-card__more', 'aria-hidden': 'true' }, '+' + more ) : null
				);
			} )
		);
	}

	function Card( { template, onOpen } ) {
		const pages = Array.isArray( template.pages ) ? template.pages.length : 1;
		// The long screenshot of the homepage when there is one: the card is taller than the 4:3 picture.
		const first = Array.isArray( template.pages ) && template.pages[ 0 ] ? template.pages[ 0 ] : null;
		const image = ( first && first.preview ) || template.image;
		const imageSet = ( first && first.preview && first.previewSet ) || ( ! ( first && first.preview ) && template.imageSet ) || null;

		return el(
			'article',
			{ className: 'bst-card' },
			el(
				'div',
				{ className: 'bst-card__visual' },
			el(
				'button',
				{
					type: 'button',
					className: 'bst-card__media',
					onClick: function () {
						onOpen( template );
					},
					'aria-label': sprintf( /* translators: %s: template name. */ __( 'Open template %s', 'blocks-starter-templates' ), template.name ),
				},
				image ? el( LazyImg, { src: image, set: imageSet } ) : null,
				template.premium ? proBadge() : null,
				template.isNew ? newBadge() : null,
				pages > 1
					? el( 'span', { className: 'bst-card__pages' }, sprintf( /* translators: %d: number of pages. */ _n( '%d page', '%d pages', pages, 'blocks-starter-templates' ), pages ) )
					: null
			),
			// Subpages lie over the bottom of the picture.
			subpages( template, onOpen )
			),
			el( 'h3', { className: 'bst-card__title' }, template.name ),
			el(
				'div',
				{ className: 'bst-card__actions' },
				// The live demo, when the template has one; the preview of each page is in the next step.
				template.link
					? el( 'a', { className: 'bst-btn bst-btn--secondary', href: template.link, target: '_blank', rel: 'noopener noreferrer' }, __( 'Live demo', 'blocks-starter-templates' ) )
					: null,
				// A locked PRO template: "Buy PRO" (or Activate / Renew) right on the card; the image still opens the detail.
				template.action
					? licenseButton( template.action )
					: el(
							'button',
							{
								type: 'button',
								className: 'bst-btn bst-btn--primary',
								onClick: function () {
									onOpen( template );
								},
							},
							pages > 1 ? __( 'Choose pages', 'blocks-starter-templates' ) : __( 'Select', 'blocks-starter-templates' )
					  )
			)
		);
	}

	/** One plugin or the theme with its status and an install / activate button. */
	function Dependency( { item, type, busy, disabled, onAction } ) {
		const isTheme = 'theme' === type;
		const canInstall = isTheme ? caps.installThemes : caps.installPlugins;
		const canActivate = isTheme ? caps.switchThemes : caps.activatePlugins;
		const labels = {
			active: __( 'Active', 'blocks-starter-templates' ),
			installed: __( 'Installed, not active', 'blocks-starter-templates' ),
			missing: __( 'Not installed', 'blocks-starter-templates' ),
		};

		let action = null;
		if ( 'missing' === item.status && item.link ) {
			// Our theme, not on WordPress.org yet: its page says what it is and has the download.
			return el(
				'li',
				{ className: 'bst-dep is-missing' },
				el( 'span', { className: 'bst-dep__name' }, item.name ),
				el( 'span', { className: 'bst-dep__status' }, labels.missing ),
				el(
					'a',
					{ className: 'bst-btn bst-btn--small', href: item.link, target: '_blank', rel: 'noopener noreferrer' },
					__( 'Learn more', 'blocks-starter-templates' )
				)
			);
		}
		if ( 'missing' === item.status && item.download ) {
			// Not on WordPress.org yet: download the ZIP and upload it in Appearance > Themes / Plugins > Add New.
			return el(
				'li',
				{ className: 'bst-dep is-missing' },
				el( 'span', { className: 'bst-dep__name' }, item.name ),
				el( 'span', { className: 'bst-dep__status' }, labels.missing ),
				el(
					'a',
					{ className: 'bst-btn bst-btn--small', href: item.download, target: '_blank', rel: 'noopener noreferrer' },
					__( 'Download ZIP', 'blocks-starter-templates' )
				),
				el(
					'span',
					{ className: 'bst-dep__note' },
					isTheme
						? __( 'Then upload it in Appearance > Themes > Add New > Upload Theme.', 'blocks-starter-templates' )
						: __( 'Then upload it in Plugins > Add New > Upload Plugin.', 'blocks-starter-templates' )
				)
			);
		}
		if ( 'missing' === item.status && canInstall && canActivate ) {
			action = __( 'Install & activate', 'blocks-starter-templates' );
		} else if ( 'missing' === item.status && canInstall ) {
			action = __( 'Install', 'blocks-starter-templates' );
		} else if ( 'installed' === item.status && canActivate ) {
			action = __( 'Activate', 'blocks-starter-templates' );
		}

		let button = null;
		if ( action ) {
			button = el(
				'button',
				{
					type: 'button',
					className: 'bst-btn bst-btn--small' + ( busy ? ' is-busy' : '' ),
					disabled: disabled,
					onClick: function () {
						onAction( type, item, 'missing' !== item.status || canActivate );
					},
				},
				busy ? ( 'missing' === item.status ? __( 'Installing…', 'blocks-starter-templates' ) : __( 'Activating…', 'blocks-starter-templates' ) ) : action
			);
		} else if ( 'active' !== item.status ) {
			button = el( 'a', { className: 'bst-dep__link', href: isTheme ? config.themesUrl : config.pluginsUrl, target: '_blank', rel: 'noopener noreferrer' }, __( 'Ask an administrator', 'blocks-starter-templates' ) );
		}

		return el(
			'li',
			{ className: 'bst-dep is-' + item.status },
			el( 'span', { className: 'bst-dep__name' }, item.name ),
			el( 'span', { className: 'bst-dep__status' }, labels[ item.status ] || item.status ),
			button
		);
	}

	function DependencyGroup( { title, help, items, type, busySlug, onAction } ) {
		// Plugins and the theme that are already active need nothing more, so they are not listed.
		items = ( items || [] ).filter( function ( item ) {
			return 'active' !== item.status || busySlug === type + ':' + item.slug;
		} );
		if ( ! items.length ) {
			return null;
		}

		return el(
			'div',
			{ className: 'bst-deps' },
			el( 'h4', { className: 'bst-deps__title' }, title ),
			help ? el( 'p', { className: 'bst-deps__help' }, help ) : null,
			el(
				'ul',
				{ className: 'bst-deps__list' },
				items.map( function ( item ) {
					return el( Dependency, {
						key: item.slug,
						item: item,
						type: type,
						busy: busySlug === type + ':' + item.slug,
						disabled: !! busySlug,
						onAction: onAction,
					} );
				} )
			)
		);
	}

	/** Second step: choose the page of the template, install what it needs, import. */
	/** Page templates of the theme for a post type ("" = default template). */
	function pageTemplates( postType ) {
		const all = config.pageTemplates || {};
		return Array.isArray( all[ postType ] ) ? all[ postType ] : [];
	}

	/**
	 * Preselected page template: a canvas template for templates with their own header and footer (when they are
	 * imported, withParts not false), otherwise the current one.
	 */
	function defaultPageTemplate( template, postType, current, withParts ) {
		if ( template && template.canvas && false !== withParts ) {
			const canvas = pageTemplates( postType ).find( function ( item ) {
				return item.canvas;
			} );
			if ( canvas ) {
				return canvas.slug;
			}
		}
		return current || '';
	}

	/**
	 * "Import the header and footer of the template" (templates whose files mark them). Off: only the content between
	 * them is imported and the theme shows its own header and footer.
	 */
	function PartsToggle( { template, value, onChange } ) {
		if ( ! template || ! template.parts || template.action ) {
			return null;
		}
		return el(
			'div',
			{ className: 'bst-parts' },
			el(
				'label',
				{ className: 'bst-parts__label' },
				el( 'input', {
					type: 'checkbox',
					checked: value,
					onChange: function ( event ) {
						onChange( event.target.checked );
					},
				} ),
				el( 'span', null, __( 'Import the header and footer of the template', 'blocks-starter-templates' ) )
			),
			el(
				'p',
				{ className: 'bst-parts__help' },
				value
					? __( 'The page gets the header and footer of the demo store.', 'blocks-starter-templates' )
					: __( 'Only the content between them is imported; the page shows the header and footer of your theme.', 'blocks-starter-templates' )
			)
		);
	}

	/** "Page template" select with a note about canvas pages. */
	function PageTemplatePicker( { template, postType, value, onChange, withParts } ) {
		const ownParts = template && template.canvas && false !== withParts; // The imported page brings its header and footer.
		const choices = pageTemplates( postType );
		const hasCanvas = choices.some( function ( item ) {
			return item.canvas;
		} );
		const chosen = choices.find( function ( item ) {
			return item.slug === value;
		} );

		let note = null;
		if ( chosen && chosen.canvas ) {
			note = el(
				'p',
				{ className: 'bst-canvas-note' },
				__( 'Canvas page: the header and footer of your theme are not shown, only the imported content.', 'blocks-starter-templates' ),
				ownParts ? ' ' + __( 'This template has its own header and footer.', 'blocks-starter-templates' ) : ''
			);
		} else if ( ownParts ) {
			note = el(
				'p',
				{ className: 'bst-canvas-note is-warning' },
				hasCanvas
					? __( 'This template has its own header and footer. Choose a canvas page template, otherwise the header and footer of your theme are shown as well.', 'blocks-starter-templates' )
					: __( 'This template has its own header and footer, and your theme has no canvas template for this type of content: the header and footer of your theme are shown as well. You can delete either of them after the import.', 'blocks-starter-templates' )
			);
		}

		if ( choices.length < 2 ) {
			return note;
		}

		const id = 'bst-page-template-' + postType;
		return el(
			'div',
			{ className: 'bst-page-template' },
			el( 'label', { className: 'bst-page-template__label', htmlFor: id }, __( 'Page template', 'blocks-starter-templates' ) ),
			el(
				'select',
				{
					id: id,
					className: 'bst-page-template__select',
					value: chosen ? value : '',
					onChange: function ( event ) {
						onChange( event.target.value );
					},
				},
				choices.map( function ( item ) {
					return el( 'option', { key: item.slug || 'default', value: item.slug }, item.canvas ? item.title + ' — ' + __( 'canvas', 'blocks-starter-templates' ) : item.title );
				} )
			),
			note
		);
	}

	function Detail( { template, pageKey, onPage, onBack, onImport, onPreview, busy, previewBusy, busySlug, onDependency, needsReload, picker } ) {
		const pages = Array.isArray( template.pages ) && template.pages.length ? template.pages : [ { key: '', name: template.name, image: template.image, link: template.link } ];
		const page = pages.find( function ( item ) {
			return item.key === pageKey;
		} ) || pages[ 0 ];
		const missing = ( template.requiredPlugins || [] ).filter( function ( item ) {
			return 'active' !== item.status;
		} );
		const link = page.link || template.link;
		const locked = template.action || null; // PRO template without an active license.

		let primaryLabel = sprintf( /* translators: %s: page name. */ __( 'Import "%s"', 'blocks-starter-templates' ), page.name );
		if ( busy ) {
			primaryLabel = __( 'Importing…', 'blocks-starter-templates' );
		} else if ( needsReload ) {
			primaryLabel = __( 'Reload the editor and import', 'blocks-starter-templates' );
		}

		return el(
			'div',
			{ className: 'bst-detail' + ( pages.length > 1 ? ' has-pages' : '' ) },
			el(
				'div',
				{ className: 'bst-detail__main' },
				el(
					'div',
					{ className: 'bst-detail__preview', tabIndex: 0, 'aria-label': sprintf( /* translators: %s: page name. */ __( 'Preview of %s', 'blocks-starter-templates' ), page.name ) },
					page.preview || page.image
						? el( 'img', { key: page.key, src: page.preview || page.image, alt: '' } )
						: el( 'div', { className: 'bst-detail__empty' }, __( 'No preview image', 'blocks-starter-templates' ) )
				)
			),
			pages.length > 1
				? el(
						'div',
						{ className: 'bst-pages', role: 'group', 'aria-label': __( 'Pages of the template', 'blocks-starter-templates' ) },
						pages.map( function ( item ) {
							const active = item.key === page.key;
							return el(
								'button',
								{
									key: item.key,
									type: 'button',
									className: 'bst-page' + ( active ? ' is-active' : '' ),
									'aria-pressed': active ? 'true' : 'false',
									onClick: function () {
										onPage( item.key );
									},
								},
								el( 'span', { className: 'bst-page__img' }, item.image ? el( LazyImg, { key: item.image, src: item.image, set: item.imageSet, sizes: '200px' } ) : null ),
								el( 'span', { className: 'bst-page__name' }, item.name )
							);
						} )
				  )
				: null,
			el(
				'aside',
				{ className: 'bst-detail__side' },
				el(
					'div',
					{ className: 'bst-detail__scroll' },
				el(
					'button',
					{ type: 'button', className: 'bst-back', onClick: onBack },
					'← ' + __( 'All templates', 'blocks-starter-templates' )
				),
				el( 'h3', { className: 'bst-detail__title' }, template.name ),
				template.description ? el( 'p', { className: 'bst-detail__desc' }, template.description ) : null,
				el(
					'p',
					{ className: 'bst-detail__info' },
					__( 'The blocks, texts and settings of the page are imported; the pictures are copied into your Media Library. Store templates show the products and categories of your own store.', 'blocks-starter-templates' )
				),
				locked ? null : picker || null,
				el( DependencyGroup, {
					title: __( 'Required plugins', 'blocks-starter-templates' ),
					help: __( 'The pages use blocks of these plugins. They must be active before you import.', 'blocks-starter-templates' ),
					items: template.requiredPlugins,
					type: 'plugin',
					busySlug: busySlug,
					onAction: onDependency,
				} ),
				el( DependencyGroup, {
					title: __( 'Recommended plugins', 'blocks-starter-templates' ),
					items: template.recommendedPlugins,
					type: 'plugin',
					busySlug: busySlug,
					onAction: onDependency,
				} ),
				el( DependencyGroup, {
					title: __( 'Recommended theme', 'blocks-starter-templates' ),
					help: __( 'The template was designed with this theme. Activating a theme changes the look of the whole site.', 'blocks-starter-templates' ),
					items: template.recommendedTheme ? [ template.recommendedTheme ] : [],
					type: 'theme',
					busySlug: busySlug,
					onAction: onDependency,
				} )
				),
				el(
					'div',
					{ className: 'bst-detail__actions' },
					missing.length
						? el(
								'p',
								{ className: 'bst-detail__note', role: 'status' },
								sprintf( /* translators: %s: list of plugin names. */ __( 'Activate the required plugins first: %s.', 'blocks-starter-templates' ), missing.map( function ( item ) {
									return item.name;
								} ).join( ', ' ) )
						  )
						: null,
					locked
						? el(
								'p',
								{ className: 'bst-detail__pro' },
								'activate' === locked.type
									? __( 'This is a PRO template. Activate your PRO license to preview and import it.', 'blocks-starter-templates' )
									: 'renew' === locked.type
									? __( 'This is a PRO template. Your PRO license has expired; renew it to preview and import the template.', 'blocks-starter-templates' )
									: __( 'This is a PRO template. It is included in Starter Templates PRO.', 'blocks-starter-templates' )
						  )
						: null,
					locked
						? null
						: el(
								'p',
								{ className: 'bst-detail__warning' },
								PAGE
									? __( 'Importing creates a new draft post or page with this content and opens it in the editor. Nothing else on your site changes.', 'blocks-starter-templates' )
									: __( 'Importing replaces the current content of the page you are editing. To add only a part of a page, use Sections.', 'blocks-starter-templates' )
						  ),
					needsReload && ! missing.length
						? el( 'p', { className: 'bst-detail__note', role: 'status' }, __( 'New plugins were activated. The editor reloads to load their blocks; your changes are saved as a draft first.', 'blocks-starter-templates' ) )
						: null,
					locked
						? el( 'div', { className: 'bst-detail__buttons' }, licenseButton( locked ) )
						: el(
						'div',
						{ className: 'bst-detail__buttons' },
						onPreview && el(
							'button',
							{
								type: 'button',
								className: 'bst-btn bst-btn--secondary' + ( previewBusy ? ' is-busy' : '' ),
								disabled: busy || previewBusy || !! busySlug || missing.length > 0 || needsReload,
								title: __( 'Opens this page in a new tab with your theme and your products, without changing the page you are editing.', 'blocks-starter-templates' ),
								onClick: function () {
									onPreview( template, page );
								},
							},
							previewBusy ? __( 'Preparing…', 'blocks-starter-templates' ) : __( 'Preview', 'blocks-starter-templates' )
						),
						el(
							'button',
							{
								type: 'button',
								className: 'bst-btn bst-btn--primary' + ( busy ? ' is-busy' : '' ),
								disabled: busy || !! busySlug || missing.length > 0,
								onClick: function () {
									onImport( template, page );
								},
							},
							primaryLabel
						)
					),
					link
						? el( 'a', { className: 'bst-detail__demo', href: link, target: '_blank', rel: 'noopener noreferrer' }, __( 'Open the live demo', 'blocks-starter-templates' ) + ' ↗' )
						: null
				)
			)
		);
	}

	/**
	 * Inserts blocks where the user is editing: after the selected block (in the same parent when that parent
	 * accepts them, otherwise after its top-level block), in place of an empty paragraph, or at the end.
	 */
	function insertAtCursor( blocks ) {
		const editor = select( 'core/block-editor' );
		const actions = dispatch( 'core/block-editor' );
		const selected = editor.getSelectedBlockClientId();

		if ( ! selected ) {
			actions.insertBlocks( blocks, editor.getBlockCount(), undefined, true );
			return;
		}

		const block = editor.getBlock( selected );
		if ( block && typeof wp.blocks.isUnmodifiedDefaultBlock === 'function' && wp.blocks.isUnmodifiedDefaultBlock( block ) ) {
			actions.replaceBlocks( selected, blocks );
			return;
		}

		let target = selected;
		let root = editor.getBlockRootClientId( target );
		const fits = function ( rootId ) {
			return blocks.every( function ( item ) {
				return editor.canInsertBlockType( item.name, rootId );
			} );
		};
		while ( root && ! fits( root ) ) {
			target = root;
			root = editor.getBlockRootClientId( target );
		}

		actions.insertBlocks( blocks, editor.getBlockIndex( target ) + 1, root || undefined, true );
	}

	/** Short PRO line on the card of a locked block. */
	function proLine( action ) {
		return {
			activate: __( 'PRO – activate your license', 'blocks-starter-templates' ),
			renew: __( 'PRO – license expired', 'blocks-starter-templates' ),
		}[ action.type ] || __( 'Included in Starter Templates PRO', 'blocks-starter-templates' );
	}

	function SectionCard( { section, busy, disabled, onInsert } ) {
		const missing = ( section.requiredPlugins || [] ).filter( function ( item ) {
			return 'active' !== item.status;
		} );
		const locked = section.action || null; // PRO block without the PRO plugin or an active license.
		const media = [
			section.image ? el( LazyImg, { key: 'img', src: section.image, set: section.imageSet, sizes: '(max-width: 960px) 100vw, 420px' } ) : el( 'span', { key: 'img', className: 'bst-section__empty' }, section.name ),
			section.premium ? el( 'span', { key: 'pro' }, proBadge() ) : null,
			section.isNew ? el( 'span', { key: 'new' }, newBadge() ) : null,
		];

		return el(
			'article',
			{ className: 'bst-section' + ( locked ? ' is-locked' : '' ) },
			// A locked block opens its live demo; the others are inserted.
			locked && section.link
				? el(
						'a',
						{
							className: 'bst-section__media',
							href: section.link,
							target: '_blank',
							rel: 'noopener noreferrer',
							'aria-label': sprintf( /* translators: %s: block name. */ __( 'Live demo of %s (opens in a new tab)', 'blocks-starter-templates' ), section.name ),
						},
						media
				  )
				: el(
						'button',
						{
							type: 'button',
							className: 'bst-section__media',
							disabled: !! locked || disabled || missing.length > 0,
							onClick: function () {
								onInsert( section );
							},
							'aria-label': sprintf( /* translators: %s: block name. */ __( 'Insert %s', 'blocks-starter-templates' ), section.name ),
						},
						media
				  ),
			el(
				'div',
				{ className: 'bst-section__bar' },
				el(
					'div',
					{ className: 'bst-section__text' },
					el( 'h3', { className: 'bst-section__title' }, section.name ),
					locked
						? el( 'span', { className: 'bst-section__pro' }, proLine( locked ) )
						: missing.length
						? el( 'span', { className: 'bst-section__needs' }, sprintf( /* translators: %s: list of plugin names. */ __( 'Needs %s', 'blocks-starter-templates' ), missing.map( function ( item ) {
								return item.name;
						  } ).join( ', ' ) ) )
						: el(
								'span',
								{ className: 'bst-section__cats' },
								( section.categories || [] ).join( ' · ' )
						  )
				),
				locked
					? el(
							'div',
							{ className: 'bst-section__actions' },
							section.link
								? el(
										'a',
										{
											className: 'bst-btn bst-btn--secondary bst-btn--small-primary',
											href: section.link,
											target: '_blank',
											rel: 'noopener noreferrer',
										},
										__( 'Live demo', 'blocks-starter-templates' )
								  )
								: null,
							licenseButton( locked, ' bst-btn--small-primary' )
					  )
					: el(
					'div',
					{ className: 'bst-section__actions' },
					el(
						'button',
						{
							type: 'button',
							className: 'bst-btn bst-btn--primary bst-btn--small-primary' + ( busy ? ' is-busy' : '' ),
							disabled: disabled || missing.length > 0,
							onClick: function () {
								onInsert( section );
							},
						},
						busy ? __( 'Inserting…', 'blocks-starter-templates' ) : __( 'Insert', 'blocks-starter-templates' )
					)
				)
			)
		);
	}

	// Free, PRO and new items of a list: the "All / Free / PRO" filter is shown when the list has both editions,
	// "New" when something was added in the last 30 days.
	function editionCounts( items ) {
		const list = items || [];
		const pro = list.filter( function ( item ) {
			return item.premium;
		} ).length;
		const fresh = list.filter( function ( item ) {
			return item.isNew;
		} ).length;
		return { all: list.length, free: list.length - pro, pro: pro, new: fresh };
	}

	function inEdition( item, edition ) {
		if ( 'new' === edition ) {
			return !! item.isNew;
		}
		return 'all' === edition || ( 'pro' === edition ) === !! item.premium;
	}

	function EditionFilter( { edition, counts, onChange } ) {
		if ( ( ! counts.free || ! counts.pro ) && ! counts.new ) {
			return null;
		}
		return el(
			'div',
			{ className: 'bst-edition', role: 'group', 'aria-label': __( 'Free or PRO', 'blocks-starter-templates' ) },
			[
				[ 'all', __( 'All', 'blocks-starter-templates' ) ],
				[ 'free', __( 'Free', 'blocks-starter-templates' ) ],
				[ 'pro', __( 'PRO', 'blocks-starter-templates' ) ],
				[ 'new', __( 'New', 'blocks-starter-templates' ) ],
			].filter( function ( item ) {
				return counts[ item[ 0 ] ] || 'all' === item[ 0 ];
			} ).map( function ( item ) {
				return el(
					'button',
					{
						key: item[ 0 ],
						type: 'button',
						className: 'bst-edition__btn' + ( edition === item[ 0 ] ? ' is-active' : '' ),
						'aria-pressed': edition === item[ 0 ],
						onClick: function () {
							onChange( item[ 0 ] );
						},
					},
					item[ 1 ],
					el( 'span', { className: 'bst-edition__count' }, counts[ item[ 0 ] ] )
				);
			} )
		);
	}

	// The switches and the note stay in view; only the list of categories scrolls when the window is low.
	function SectionSidebar( { categories, counts, checked, onToggle, onClear, help, top, edition } ) {
		const ref = useRef( null );
		// Ends at the bottom of the window also before it sticks. In the window of the editor the dark panel reaches the
		// bottom edge; on the Templates admin page it is not sticky and as long as its list.
		useEffect( function () {
			const fit = function () {
				const aside = ref.current;
				if ( ! aside || 'sticky' !== window.getComputedStyle( aside ).position ) {
					if ( aside ) {
						aside.style.maxHeight = '';
					}
					return;
				}
				aside.style.maxHeight = Math.max( 240, window.innerHeight - Math.max( aside.getBoundingClientRect().top, 0 ) - ( PAGE ? 24 : 0 ) ) + 'px';
			};
			fit();
			window.addEventListener( 'resize', fit );
			window.addEventListener( 'scroll', fit, true );
			return function () {
				window.removeEventListener( 'resize', fit );
				window.removeEventListener( 'scroll', fit, true );
			};
		}, [] );
		return el(
			'aside',
			{ className: 'bst-sidebar', ref: ref },
			el(
				'div',
				{ className: 'bst-sidebar__head' },
				top || null,
				edition ? el( EditionFilter, edition ) : null,
				el(
					'div',
					{ className: 'bst-sidebar__titlebar' },
					el( 'h3', { className: 'bst-sidebar__title' }, __( 'Show', 'blocks-starter-templates' ) ),
					checked.length
						? el( 'button', { type: 'button', className: 'bst-sidebar__clear', onClick: onClear }, __( 'Show all', 'blocks-starter-templates' ) )
						: null
				)
			),
			el(
				'ul',
				{ className: 'bst-sidebar__list', tabIndex: 0, 'aria-label': __( 'Categories', 'blocks-starter-templates' ) },
				categories.map( function ( name ) {
					const id = 'bst-cat-' + name.toLowerCase().replace( /[^a-z0-9]+/g, '-' );
					return el(
						'li',
						{ key: name },
						el(
							'label',
							{ className: 'bst-check', htmlFor: id },
							el( 'input', {
								id: id,
								type: 'checkbox',
								checked: checked.indexOf( name ) !== -1,
								onChange: function () {
									onToggle( name );
								},
							} ),
							el( 'span', { className: 'bst-check__label' }, name ),
							el( 'span', { className: 'bst-check__count' }, counts[ name ] || 0 )
						)
					);
				} )
			),
			help ? el( 'p', { className: 'bst-sidebar__help' }, help ) : null
		);
	}

	// The window opens again in the mode used last (Templates, Sections or Presets) while the editor stays open.
	let lastMode = 'templates';

	function Popup( { onClose, initial } ) {
		const [ templates, setTemplates ] = useState( null );
		const [ error, setError ] = useState( '' );
		const [ query, setQuery ] = useState( '' );
		const [ tplChecked, setTplChecked ] = useState( [] ); // Checked template categories; none = all.
		const [ busyId, setBusyId ] = useState( '' );
		const [ view, setView ] = useState( initial || null ); // { id, page } of the open template, or null for the grid.
		const [ busySlug, setBusySlug ] = useState( '' );
		const [ needsReload, setNeedsReload ] = useState( false );
		const [ previewBusy, setPreviewBusy ] = useState( false );
		const [ mode, setMode ] = useState( initial || PAGE ? 'templates' : lastMode ); // "templates", "blocks" (sections) or "presets".
		const [ creating, setCreating ] = useState( null ); // Admin page: { template, page } waiting for the post type and title.
		const [ pageTemplate, setPageTemplate ] = useState( null ); // Editor: chosen page template; null = preselected.
		const [ withParts, setWithParts ] = useState( true ); // Import the header and footer of the template.
		const [ libraries, setLibraries ] = useState( {} ); // Loaded blocks per type: { sections: [], presets: [] }.
		const [ checked, setChecked ] = useState( [] );
		// "all", "free", "pro" or "new" items, in every mode; the notice of new templates opens with "new" (?bst_new=1).
		const [ edition, setEdition ] = useState( /[?&]bst_new=1/.test( window.location.search ) ? 'new' : 'all' );
		const [ insertingId, setInsertingId ] = useState( '' );
		const [ fileBusy, setFileBusy ] = useState( false );
		const searchRef = useRef( null );
		const fileRef = useRef( null );

		// "Sections" (mode "blocks") and "Presets" are both libraries of blocks inserted at the cursor; they differ only in their source.
		const isLibrary = 'templates' !== mode;
		const libraryType = 'presets' === mode ? 'presets' : 'sections';
		const sections = isLibrary && undefined !== libraries[ libraryType ] ? libraries[ libraryType ] : null;

		const load = useCallback( function () {
			return apiFetch( { path: '/bst/v1/templates' } ).then( function ( data ) {
				setTemplates( Array.isArray( data ) ? data : [] );
			} );
		}, [] );

		useEffect( function () {
			let active = true;
			load().catch( function ( e ) {
				if ( active ) {
					setError( errorMessage( e ) );
					setTemplates( [] );
				}
			} );
			return function () {
				active = false;
			};
		}, [ load ] );

		useEffect(
			function () {
				if ( PAGE ) {
					return; // A normal admin page: it scrolls and has nothing to close.
				}
				document.body.classList.add( 'bst-no-scroll' );
				if ( searchRef.current ) {
					searchRef.current.focus();
				}

				function onKey( event ) {
					if ( event.key === 'Escape' ) {
						event.stopPropagation();
						onClose();
					}
				}
				document.addEventListener( 'keydown', onKey, true );

				return function () {
					document.removeEventListener( 'keydown', onKey, true );
					document.body.classList.remove( 'bst-no-scroll' );
				};
			},
			[ onClose ]
		);

		const templateCategories = useMemo(
			function () {
				const found = [];
				const counts = {};
				( templates || [] ).forEach( function ( item ) {
					( Array.isArray( item.categories ) ? item.categories : [] ).forEach( function ( name ) {
						if ( found.indexOf( name ) === -1 ) {
							found.push( name );
						}
						counts[ name ] = ( counts[ name ] || 0 ) + 1;
					} );
				} );
				return { names: found, counts: counts };
			},
			[ templates ]
		);

		// The search looks in the name, the description, the categories and the page names of a template; every
		// word has to be found, in any order.
		const words = useMemo(
			function () {
				return query.trim().toLowerCase().split( /\s+/ ).filter( Boolean );
			},
			[ query ]
		);
		const templateText = function ( item ) {
			return [ item.name, item.description ]
				.concat( item.categories || [] )
				.concat( ( item.pages || [] ).map( function ( page ) {
					return page.name;
				} ) )
				.join( ' ' )
				.toLowerCase();
		};
		const found = function ( text ) {
			return words.every( function ( word ) {
				return text.indexOf( word ) !== -1;
			} );
		};

		const visible = useMemo(
			function () {
				return ( templates || [] ).filter( function ( item ) {
					const inCategory = ! tplChecked.length || ( Array.isArray( item.categories ) && item.categories.some( function ( name ) {
						return tplChecked.indexOf( name ) !== -1;
					} ) );
					return inCategory && inEdition( item, edition ) && ( ! words.length || found( templateText( item ) ) );
				} );
			},
			[ templates, words, tplChecked, edition ]
		);

		// A section also matches the description and categories of the demo it comes from: the same demo name in the
		// link (/template-demos/<demo>/; the host differs on the demo site itself).
		const demoName = function ( link ) {
			const m = /\/template-demos\/([^/?#]+)/.exec( String( link || '' ) );
			return m ? m[ 1 ] : '';
		};
		const demoTexts = useMemo(
			function () {
				const map = {};
				( templates || [] ).forEach( function ( item ) {
					const name = demoName( item.link );
					if ( name ) {
						map[ name ] = templateText( item );
					}
				} );
				return map;
			},
			[ templates ]
		);

		useEffect(
			function () {
				if ( ! isLibrary || null !== sections ) {
					return;
				}
				const type = libraryType;
				function store( list ) {
					setLibraries( function ( previous ) {
						const next = Object.assign( {}, previous );
						next[ type ] = list;
						return next;
					} );
				}
				apiFetch( { path: '/bst/v1/sections?type=' + encodeURIComponent( type ) } )
					.then( function ( data ) {
						store( Array.isArray( data ) ? data : [] );
					} )
					.catch( function ( e ) {
						setError( errorMessage( e ) );
						store( [] );
					} );
			},
			[ isLibrary, libraryType, sections ]
		);

		const sectionCategories = useMemo(
			function () {
				const found = [];
				const counts = {};
				( sections || [] ).forEach( function ( item ) {
					( item.categories || [] ).forEach( function ( name ) {
						if ( found.indexOf( name ) === -1 ) {
							found.push( name );
						}
						counts[ name ] = ( counts[ name ] || 0 ) + 1;
					} );
				} );
				return { names: found, counts: counts };
			},
			[ sections ]
		);

		const visibleSections = useMemo(
			function () {
				return ( sections || [] ).filter( function ( item ) {
					const inCategory = ! checked.length || ( item.categories || [] ).some( function ( name ) {
						return checked.indexOf( name ) !== -1;
					} );
					const text = [ item.name ].concat( item.categories || [] ).join( ' ' ).toLowerCase() + ' ' + ( demoTexts[ demoName( item.link ) ] || '' );
					return inCategory && inEdition( item, edition ) && ( ! words.length || found( text ) );
				} );
			},
			[ sections, checked, words, edition, demoTexts ]
		);

		function insertSection( section ) {
			if ( insertingId ) {
				return;
			}
			setError( '' );
			setInsertingId( section.id );

			apiFetch( {
				path: '/bst/v1/section',
				method: 'POST',
				data: { id: section.id, post_id: currentPostId(), type: libraryType },
			} )
				.then( function ( result ) {
					const blocks = toBlocks( result && result.blocks );
					if ( ! blocks.length ) {
						throw new Error( __( 'It does not contain anything that can be used on this site.', 'blocks-starter-templates' ) );
					}
					insertAtCursor( blocks );
					notice( 'success', sprintf( /* translators: %s: block name. */ __( '"%s" inserted.', 'blocks-starter-templates' ), section.name ) );
					onClose();
				} )
				.catch( function ( e ) {
					setError( errorMessage( e ) );
				} )
				.then( function () {
					setInsertingId( '' );
				} );
		}

		// A different template starts with its own preselected page template.
		const viewId = view ? view.id : '';
		useEffect(
			function () {
				setPageTemplate( null );
				setWithParts( true );
			},
			[ viewId ]
		);

		const current = view && templates
			? templates.find( function ( item ) {
					return item.id === view.id;
			  } )
			: null;

		function installDependency( type, item, activate ) {
			if ( busySlug ) {
				return;
			}
			if ( 'theme' === type && activate && ! window.confirm( sprintf( /* translators: %s: theme name. */ __( 'Activate the theme "%s"? It changes the look of the whole site.', 'blocks-starter-templates' ), item.name ) ) ) {
				return;
			}
			setError( '' );
			setBusySlug( type + ':' + item.slug );

			apiFetch( {
				path: '/bst/v1/dependency',
				method: 'POST',
				data: { type: type, slug: item.slug, activate: activate },
			} )
				.then( function ( result ) {
					if ( ! PAGE && 'plugin' === type && result && 'active' === result.status && 'active' !== item.status ) {
						// Blocks of a newly activated plugin are known to the editor only after a reload.
						setNeedsReload( true );
					}
					notice( 'success', 'active' === ( result && result.status )
						? sprintf( /* translators: %s: plugin or theme name. */ __( '"%s" is active.', 'blocks-starter-templates' ), item.name )
						: sprintf( /* translators: %s: plugin or theme name. */ __( '"%s" is installed.', 'blocks-starter-templates' ), item.name ) );
					return load();
				} )
				.catch( function ( e ) {
					setError( errorMessage( e ) );
				} )
				.then( function () {
					setBusySlug( '' );
				} );
		}

		/**
		 * Live preview: the page is built from the template like an import, saved in a temporary draft
		 * and opened in a new tab. The tab is opened at once so the browser does not block it as a pop-up.
		 */
		function previewPage( template, page ) {
			if ( previewBusy ) {
				return;
			}
			const tab = window.open( '', '_blank' );
			setError( '' );
			setPreviewBusy( true );

			apiFetch( {
				path: '/bst/v1/import',
				method: 'POST',
				data: { id: template.id, page: page.key || '', post_id: currentPostId(), media: false, parts: withParts }, // The preview keeps the images remote.
			} )
				.then( function ( result ) {
					const blocks = toBlocks( result && result.blocks );
					if ( ! blocks.length ) {
						throw new Error( __( 'The template does not contain any usable blocks.', 'blocks-starter-templates' ) );
					}
					// The page template chosen for the import (a canvas template for templates with their own header
					// and footer), so the preview looks like the imported page.
					const pageTemplate = PAGE ? defaultPageTemplate( template, 'page', '', withParts ) : editorTemplates( template ).chosen;
					return apiFetch( {
						path: '/bst/v1/preview',
						method: 'POST',
						data: { title: page.name, content: wp.blocks.serialize( blocks ), template: pageTemplate || '' },
					} );
				} )
				.then( function ( result ) {
					if ( ! result || ! result.url ) {
						throw new Error( __( 'The preview could not be created.', 'blocks-starter-templates' ) );
					}
					if ( tab && ! tab.closed ) {
						tab.location.href = result.url;
					} else {
						window.open( result.url, '_blank', 'noopener' );
					}
				} )
				.catch( function ( e ) {
					if ( tab && ! tab.closed ) {
						tab.close();
					}
					setError( errorMessage( e ) );
				} )
				.then( function () {
					setPreviewBusy( false );
				} );
		}

		function reloadAndImport( template, page ) {
			try {
				window.sessionStorage.setItem( REOPEN_KEY, JSON.stringify( { id: template.id, page: page.key, autoImport: true, parts: withParts } ) );
			} catch ( e ) {}

			const editor = select( 'core/editor' );
			const unsaved = editor.isEditedPostDirty() || editor.isEditedPostNew();
			( unsaved ? Promise.resolve( dispatch( 'core/editor' ).savePost() ) : Promise.resolve() ).then( function () {
				// A new post has its own address only after the first save, so open it by ID instead of reloading post-new.php.
				const id = currentPostId();
				window.location.href = id ? 'post.php?post=' + encodeURIComponent( id ) + '&action=edit' : window.location.href;
			} );
		}

		/** Editor: post type, current and chosen page template of the post being edited. */
		function editorTemplates( template ) {
			if ( PAGE ) {
				return null;
			}
			const editor = select( 'core/editor' );
			const postType = editor.getCurrentPostType();
			const now = editor.getEditedPostAttribute( 'template' ) || '';
			return {
				postType: postType,
				current: now,
				chosen: null !== pageTemplate ? pageTemplate : defaultPageTemplate( template, postType, now, withParts ),
			};
		}

		function importTemplate( template, page, save, parts ) {
			const keepParts = undefined === parts ? withParts : parts; // After a reload: the choice made before it.
			if ( busyId ) {
				return;
			}
			if ( PAGE ) {
				setCreating( { template: template, page: page } );
				return;
			}
			if ( needsReload ) {
				reloadAndImport( template, page );
				return;
			}
			setError( '' );
			setBusyId( template.id );

			apiFetch( {
				path: '/bst/v1/import',
				method: 'POST',
				data: {
					id: template.id,
					page: page.key || '',
					post_id: currentPostId(),
					parts: keepParts,
				},
			} )
				.then( function ( result ) {
					const blocks = toBlocks( result && result.blocks );
					if ( ! blocks.length ) {
						throw new Error( __( 'The template does not contain any usable blocks.', 'blocks-starter-templates' ) );
					}
					if ( applyBlocks( blocks, result.title ) ) {
						// The page template chosen in the detail (not after the admin page: it was chosen there).
						const tpl = save ? null : editorTemplates( template );
						if ( tpl && tpl.chosen !== tpl.current && pageTemplates( tpl.postType ).some( function ( item ) {
							return item.slug === tpl.chosen;
						} ) ) {
							dispatch( 'core/editor' ).editPost( { template: tpl.chosen } );
						}
						if ( save ) {
							// A draft made on the Blocks Starter Templates > Templates Import page keeps its content right away.
							dispatch( 'core/editor' ).savePost();
						}
						notice( 'success', sprintf( /* translators: %s: page name. */ __( '"%s" imported.', 'blocks-starter-templates' ), page.name ) );
						onClose();
					}
				} )
				.catch( function ( e ) {
					setError( errorMessage( e ) );
				} )
				.then( function () {
					setBusyId( '' );
				} );
		}

		// After "Reload the editor and import": continue with the import once the templates are loaded.
		useEffect(
			function () {
				if ( ! current || ! view || ! view.autoImport || autoImported ) {
					return;
				}
				autoImported = true;
				const page = ( current.pages || [] ).find( function ( item ) {
					return item.key === view.page;
				} ) || ( current.pages || [] )[ 0 ];
				setView( { id: view.id, page: view.page } );
				const parts = false !== view.parts;
				setWithParts( parts );
				if ( ! page ) {
					return;
				}
				// The editor loads the post content after start-up; importing earlier would be overwritten.
				let tries = 0;
				( function waitForEditor() {
					const editor = select( 'core/editor' );
					const ready = typeof editor.__unstableIsEditorReady === 'function' ? editor.__unstableIsEditorReady() : true;
					if ( ready || tries++ > 40 ) {
						setTimeout( function () {
							importTemplate( current, page, !! view.save, parts );
						}, 300 );
					} else {
						setTimeout( waitForEditor, 250 );
					}
				} )();
			},
			[ current ]
		);

		/** Import from file: a JSON file (Export as JSON) or a ZIP file with the images (Export as ZIP, our support). */
		function importFromFile( file ) {
			if ( ! file || fileBusy ) {
				return;
			}
			setError( '' );
			setFileBusy( true );

			uploadTemplateFile( file, PAGE, currentPostId() )
				.then( function ( result ) {
					if ( PAGE ) {
						if ( ! result || ! result.token ) {
							throw new Error( __( 'The file could not be read.', 'blocks-starter-templates' ) );
						}
						setCreating( { file: result.token, name: result.title || '' } );
						return;
					}
					const blocks = fileBlocks( result );
					if ( ! blocks.length ) {
						throw new Error( __( 'The file does not contain any usable blocks.', 'blocks-starter-templates' ) );
					}
					if ( applyBlocks( blocks, result.title ) ) {
						notice( 'success', sprintf( /* translators: %s: page name. */ __( '"%s" imported.', 'blocks-starter-templates' ), result.title || file.name ) );
						onClose();
					}
				} )
				.catch( function ( e ) {
					setError( errorMessage( e ) );
				} )
				.then( function () {
					setFileBusy( false );
				} );
		}

		/** Templates / Sections / Presets switch (in the header and at the top of the sidebar). */
		function modeSwitch( extraClass ) {
			return el(
				'div',
				{ className: 'bst-switch' + extraClass, role: 'group', 'aria-label': __( 'What to import', 'blocks-starter-templates' ) },
				[
					[ 'templates', __( 'Templates', 'blocks-starter-templates' ) ],
					[ 'blocks', __( 'Sections', 'blocks-starter-templates' ) ],
					[ 'presets', __( 'Presets', 'blocks-starter-templates' ) ],
				].filter( function ( item ) {
					return 'presets' !== item[ 0 ] || config.hasPresets;
				} ).map( function ( item ) {
					const active = item[ 0 ] === mode;
					return el(
						'button',
						{
							key: item[ 0 ],
							type: 'button',
							className: 'bst-switch__item' + ( active ? ' is-active' : '' ),
							'aria-pressed': active ? 'true' : 'false',
							onClick: function () {
								if ( item[ 0 ] !== mode ) {
									setChecked( [] ); // Categories of Sections and Presets differ.
								}
								lastMode = item[ 0 ];
								setMode( item[ 0 ] );
								setView( null );
								setError( '' );
							},
						},
						item[ 1 ]
					);
				} )
			);
		}

		let body;
		if ( isLibrary ) {
			body = null === sections
				? el( 'div', { className: 'bst-state' }, el( Spinner, null ) )
				: el(
						'div',
						{ className: 'bst-blocks' },
						el( SectionSidebar, {
							categories: sectionCategories.names,
							counts: sectionCategories.counts,
							checked: checked,
							onToggle: function ( name ) {
								setChecked( checked.indexOf( name ) !== -1 ? checked.filter( function ( item ) {
									return item !== name;
								} ) : checked.concat( [ name ] ) );
							},
							onClear: function () {
								setChecked( [] );
							},
							help: 'presets' === mode
								? __( 'Small ready-made blocks: buttons, cards, testimonials, pricing tables. They are inserted after the selected block, or at the end of the page.', 'blocks-starter-templates' )
								: __( 'Sections are inserted after the selected block, or at the end of the page. The rest of the page stays as it is.', 'blocks-starter-templates' ),
							top: PAGE ? null : modeSwitch( ' bst-switch--sidebar' ),
							edition: { edition: edition, counts: editionCounts( sections ), onChange: setEdition },
						} ),
						visibleSections.length
							? el(
									'div',
									{ className: 'bst-sections' },
									visibleSections.map( function ( section ) {
										return el( SectionCard, {
											key: section.id,
											section: section,
											busy: insertingId === section.id,
											disabled: !! insertingId,
											onInsert: insertSection,
										} );
									} )
							  )
							: el( 'p', { className: 'bst-state', role: 'status' }, 'presets' === mode ? __( 'No presets found.', 'blocks-starter-templates' ) : __( 'No sections found.', 'blocks-starter-templates' ) )
				  );
		} else if ( templates === null ) {
			body = el( 'div', { className: 'bst-state' }, el( Spinner, null ) );
		} else if ( current ) {
			body = el( Detail, {
				template: current,
				pageKey: view.page,
				onPage: function ( key ) {
					setView( { id: current.id, page: key } );
				},
				onBack: function () {
					setView( null );
					setError( '' );
				},
				onImport: importTemplate,
				// The preview makes the blocks in the browser, which needs the block editor: not on the Templates Import page
				// (there the live demo link shows the page).
				onPreview: PAGE ? null : previewPage,
				previewBusy: previewBusy,
				busy: busyId === current.id,
				busySlug: busySlug,
				onDependency: installDependency,
				needsReload: needsReload,
				picker: PAGE
					? null
					: ( function () {
							const tpl = editorTemplates( current );
							return el(
								Fragment,
								null,
								el( PartsToggle, { template: current, value: withParts, onChange: setWithParts } ),
								el( PageTemplatePicker, { template: current, postType: tpl.postType, value: tpl.chosen, onChange: setPageTemplate, withParts: withParts } )
							);
					  } )(),
			} );
		} else {
			body = el(
				'div',
				{ className: 'bst-blocks' },
				el( SectionSidebar, {
					categories: templateCategories.names,
					counts: templateCategories.counts,
					checked: tplChecked,
					onToggle: function ( name ) {
						setTplChecked( tplChecked.indexOf( name ) !== -1 ? tplChecked.filter( function ( item ) {
							return item !== name;
						} ) : tplChecked.concat( [ name ] ) );
					},
					onClear: function () {
						setTplChecked( [] );
					},
					help: PAGE
						? __( 'Choose a template to see its pages and what it needs. Each page is imported into a new draft post or page.', 'blocks-starter-templates' )
						: __( 'Choose a template to see its pages, what it needs and to import a page into the page you are editing.', 'blocks-starter-templates' ),
					top: PAGE ? null : modeSwitch( ' bst-switch--sidebar' ),
					edition: { edition: edition, counts: editionCounts( templates ), onChange: setEdition },
				} ),
				visible.length
					? el(
							'div',
							{ className: 'bst-grid' },
							visible.map( function ( template ) {
								return el( Card, {
									key: template.id,
									template: template,
									onOpen: function ( item, pageKey ) {
										setError( '' );
										setView( { id: item.id, page: pageKey || ( item.pages && item.pages[ 0 ] ? item.pages[ 0 ].key : '' ) } );
									},
								} );
							} )
					  )
					: el( 'p', { className: 'bst-state', role: 'status' }, __( 'No templates found.', 'blocks-starter-templates' ) )
			);
		}

		return el(
			'div',
			PAGE
				? { className: 'bst-modal is-page' + ( current ? ' is-detail' : ' is-blocks' ) }
				: { className: 'bst-modal' + ( current && ! isLibrary ? ' is-detail' : ' is-blocks' ), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'bst-modal-title' },
			el(
				'header',
				{ className: 'bst-modal__header' },
				PAGE ? el( 'h2', { className: 'bst-page-title' }, __( 'Templates', 'blocks-starter-templates' ) ) : el(
					'div',
					{ className: 'bst-brand' },
					config.logo ? el( 'img', { src: config.logo, alt: '', width: 36, height: 36 } ) : null,
					el( 'h2', { className: 'bst-brand__name', id: 'bst-modal-title' }, pluginName )
				),
				PAGE ? null : modeSwitch( '' ),
				el(
					'div',
					{ className: 'bst-tools' },
					current && ! isLibrary
						? null
						: el( 'input', {
								ref: searchRef,
								type: 'search',
								className: 'bst-search',
								value: query,
								placeholder: 'presets' === mode ? __( 'Search presets…', 'blocks-starter-templates' ) : 'blocks' === mode ? __( 'Search sections…', 'blocks-starter-templates' ) : __( 'Search templates…', 'blocks-starter-templates' ),
								'aria-label': 'presets' === mode ? __( 'Search presets', 'blocks-starter-templates' ) : 'blocks' === mode ? __( 'Search sections', 'blocks-starter-templates' ) : __( 'Search templates', 'blocks-starter-templates' ),
								maxLength: 100,
								onChange: function ( event ) {
									setQuery( event.target.value );
								},
						  } ),
					el( 'input', {
						ref: fileRef,
						type: 'file',
						accept: '.json,.zip,application/json,application/zip',
						className: 'bst-file',
						tabIndex: -1,
						'aria-hidden': 'true',
						onChange: function ( event ) {
							const file = event.target.files && event.target.files[ 0 ];
							event.target.value = '';
							importFromFile( file );
						},
					} ),
					el(
						'button',
						{
							type: 'button',
							className: 'bst-upload' + ( fileBusy ? ' is-busy' : '' ),
							disabled: fileBusy,
							title: __( 'Import a JSON or ZIP file made by Export as JSON / Export as ZIP, or sent by our support.', 'blocks-starter-templates' ),
							onClick: function () {
								if ( fileRef.current ) {
									fileRef.current.click();
								}
							},
						},
						fileBusy ? el( Spinner, null ) : uploadIcon,
						el( 'span', null, fileBusy ? __( 'Importing…', 'blocks-starter-templates' ) : __( 'Import from file', 'blocks-starter-templates' ) )
					),
					PAGE
						? null
						: el(
								'button',
								{ type: 'button', className: 'bst-close', onClick: onClose, 'aria-label': __( 'Close', 'blocks-starter-templates' ) },
								closeIcon
						  )
				)
			),
			el(
				'div',
				{ className: 'bst-modal__body' },
				el(
					'div',
					{ className: 'bst-container', role: 'region', 'aria-label': 'presets' === mode ? __( 'Presets', 'blocks-starter-templates' ) : 'blocks' === mode ? __( 'Sections', 'blocks-starter-templates' ) : current ? current.name : __( 'Templates', 'blocks-starter-templates' ) },
					errorBox( error ),
					body
				)
			),
			creating
				? el( CreateDialog, {
						template: creating.template,
						page: creating.page,
						file: creating.file,
						name: creating.name,
						onCancel: function () {
							setCreating( null );
						},
				  } )
				: null
		);
	}

	/** ID of the post open in the editor; 0 on the admin page. */
	function currentPostId() {
		return PAGE ? 0 : select( 'core/editor' ).getCurrentPostId();
	}

	/**
	 * Admin page: asks for the post type and the title, creates a draft and opens it in the editor, which
	 * then imports the chosen page of the template (the same way as after "Reload the editor and import").
	 */
	function CreateDialog( { template, page, file, name, onCancel } ) {
		const types = Array.isArray( config.postTypes ) ? config.postTypes : [];
		const label = file ? name : page.name || template.name || '';
		const [ type, setType ] = useState( types.length ? types[ 0 ].slug : '' );
		const [ title, setTitle ] = useState( label );
		const [ parts, setParts ] = useState( true );
		const [ pageTpl, setPageTpl ] = useState( defaultPageTemplate( template, types.length ? types[ 0 ].slug : '', '' ) );
		const [ busy, setBusy ] = useState( false );
		const [ error, setError ] = useState( '' );
		const titleRef = useRef( null );

		useEffect( function () {
			if ( titleRef.current ) {
				titleRef.current.focus();
				titleRef.current.select();
			}
			function onKey( event ) {
				if ( event.key === 'Escape' ) {
					onCancel();
				}
			}
			document.addEventListener( 'keydown', onKey );
			return function () {
				document.removeEventListener( 'keydown', onKey );
			};
		}, [] );

		function submit( event ) {
			event.preventDefault();
			const chosen = types.find( function ( item ) {
				return item.slug === type;
			} );
			if ( ! chosen || busy ) {
				return;
			}
			setBusy( true );
			setError( '' );

			apiFetch( {
				path: '/wp/v2/' + chosen.restBase,
				method: 'POST',
				data: Object.assign( { title: title.trim(), status: 'draft' }, pageTpl ? { template: pageTpl } : {} ),
			} )
				.then( function ( post ) {
					if ( ! post || ! post.id ) {
						throw new Error( __( 'The draft could not be created.', 'blocks-starter-templates' ) );
					}
					try {
						window.sessionStorage.setItem(
							REOPEN_KEY,
							JSON.stringify( file ? { file: file, save: true } : { id: template.id, page: page.key || '', autoImport: true, save: true, parts: parts } )
						);
					} catch ( e ) {}
					window.location.href = config.editUrl + encodeURIComponent( post.id );
				} )
				.catch( function ( e ) {
					setError( errorMessage( e ) );
					setBusy( false );
				} );
		}

		return el(
			'div',
			{
				className: 'bst-create',
				onClick: function ( event ) {
					if ( event.target === event.currentTarget && ! busy ) {
						onCancel();
					}
				},
			},
			el(
				'form',
				{ className: 'bst-create__box', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'bst-create-title', onSubmit: submit },
				el( 'h2', { id: 'bst-create-title' }, label ? sprintf( /* translators: %s: page name. */ __( 'Import "%s"', 'blocks-starter-templates' ), label ) : __( 'Import the file', 'blocks-starter-templates' ) ),
				el( 'p', { className: 'bst-create__help' }, __( 'A new draft is created with this content and opened in the editor.', 'blocks-starter-templates' ) ),
				types.length > 1
					? el(
							'fieldset',
							{ className: 'bst-create__types' },
							el( 'legend', null, __( 'Create as', 'blocks-starter-templates' ) ),
							types.map( function ( item ) {
								return el(
									'label',
									{ key: item.slug, className: 'bst-create__type' + ( type === item.slug ? ' is-active' : '' ) },
									el( 'input', {
										type: 'radio',
										name: 'bst-type',
										value: item.slug,
										checked: type === item.slug,
										onChange: function () {
											setType( item.slug );
											setPageTpl( defaultPageTemplate( template, item.slug, '', parts ) );
										},
									} ),
									el( 'span', null, item.label )
								);
							} )
					  )
					: null,
				el(
					'label',
					{ className: 'bst-create__label', htmlFor: 'bst-create-name' },
					__( 'Title', 'blocks-starter-templates' )
				),
				el( 'input', {
					ref: titleRef,
					id: 'bst-create-name',
					className: 'bst-create__input',
					type: 'text',
					value: title,
					maxLength: 200,
					required: true,
					onChange: function ( event ) {
						setTitle( event.target.value );
					},
				} ),
				file ? null : el( PartsToggle, {
					template: template,
					value: parts,
					onChange: function ( next ) {
						setParts( next );
						setPageTpl( defaultPageTemplate( template, type, '', next ) );
					},
				} ),
				el( PageTemplatePicker, { template: template, postType: type, value: pageTpl, onChange: setPageTpl, withParts: parts } ),
				errorBox( error ),
				el(
					'div',
					{ className: 'bst-create__buttons' },
					el( 'button', { type: 'button', className: 'bst-btn bst-btn--secondary', onClick: onCancel, disabled: busy }, __( 'Cancel', 'blocks-starter-templates' ) ),
					el(
						'button',
						{ type: 'submit', className: 'bst-btn bst-btn--primary' + ( busy ? ' is-busy' : '' ), disabled: busy || ! title.trim() || ! types.length },
						busy ? __( 'Creating…', 'blocks-starter-templates' ) : __( 'Create and import', 'blocks-starter-templates' )
					)
				)
			)
		);
	}

	/* ------------------------------------------------------------------ */
	/* Header button                                                      */
	/* ------------------------------------------------------------------ */

	/**
	 * The editor has no official slot in the header, so a container is
	 * placed into the header toolbar (left side, next to List View) and kept there if the header re-renders.
	 */
	function useHeaderSlot() {
		const [ slot, setSlot ] = useState( null );

		useEffect( function () {
			const wrapper = document.createElement( 'div' );
			wrapper.className = 'bst-header-slot';
			let frame = 0;

			function place() {
				frame = 0;
				const toolbar = document.querySelector( '.editor-header__toolbar, .edit-post-header__toolbar' );
				if ( ! toolbar ) {
					return;
				}
				// Place the button right after the document tools (inserter, undo, redo, list view).
				const tools = toolbar.querySelector( '.editor-document-tools, .edit-post-header-toolbar' );
				const parent = tools && tools.parentNode ? tools.parentNode : toolbar;
				const before = tools && tools.parentNode ? tools.nextSibling : null;
				if ( wrapper.parentNode !== parent || wrapper.previousSibling !== ( tools || wrapper.previousSibling ) ) {
					parent.insertBefore( wrapper, before );
				}
			}

			function schedule() {
				if ( ! frame ) {
					frame = window.requestAnimationFrame( place );
				}
			}

			place();
			setSlot( wrapper );

			const observer = new window.MutationObserver( schedule );
			observer.observe( document.body, { childList: true, subtree: true } );

			return function () {
				observer.disconnect();
				if ( frame ) {
					window.cancelAnimationFrame( frame );
				}
				wrapper.remove();
			};
		}, [] );

		return slot;
	}

	/** Template and page to reopen after "Reload the editor and import" (stored before the reload). */
	function takeReopen() {
		try {
			const raw = window.sessionStorage.getItem( REOPEN_KEY );
			window.sessionStorage.removeItem( REOPEN_KEY );
			const value = raw ? JSON.parse( raw ) : null;
			if ( value && typeof value.file === 'string' ) {
				return { file: value.file, save: !! value.save };
			}
			return value && typeof value.id === 'string' ? { id: value.id, page: String( value.page || '' ), autoImport: !! value.autoImport, save: !! value.save, parts: false !== value.parts } : null;
		} catch ( e ) {
			return null;
		}
	}

	// Read once when the script starts: the editor may mount the plugin more than once.
	const reopen = PAGE ? null : takeReopen();
	let autoImported = false;

	/** A file uploaded on the Blocks Starter Templates > Templates Import page: put it into the new draft and save it. */
	function importKeptFile( token, save ) {
		let tries = 0;
		( function waitForEditor() {
			const editor = select( 'core/editor' );
			const ready = typeof editor.__unstableIsEditorReady === 'function' ? editor.__unstableIsEditorReady() : true;
			if ( ! ready && tries++ < 40 ) {
				setTimeout( waitForEditor, 250 );
				return;
			}
			setTimeout( function () {
				apiFetch( { path: '/bst/v1/import-file/' + encodeURIComponent( token ) } )
					.then( function ( result ) {
						const blocks = fileBlocks( result );
						if ( ! blocks.length ) {
							throw new Error( __( 'The file does not contain any usable blocks.', 'blocks-starter-templates' ) );
						}
						if ( applyBlocks( blocks, result.title ) ) {
							if ( save ) {
								dispatch( 'core/editor' ).savePost();
							}
							notice( 'success', sprintf( /* translators: %s: page name. */ __( '"%s" imported.', 'blocks-starter-templates' ), result.title || '' ) );
						}
					} )
					.catch( function ( e ) {
						notice( 'error', errorMessage( e ) );
					} );
			}, 300 );
		} )();
	}

	if ( reopen && reopen.file ) {
		importKeptFile( reopen.file, reopen.save );
	}

	function StarterTemplatesPlugin() {
		const [ initial ] = useState( reopen && ! reopen.file ? reopen : null );
		const [ open, setOpen ] = useState( !! initial );
		const slot = useHeaderSlot();
		const lastFocus = useRef( null );

		const openPopup = useCallback( function () {
			lastFocus.current = document.activeElement;
			setOpen( true );
		}, [] );

		const closePopup = useCallback( function () {
			setOpen( false );
			if ( lastFocus.current && typeof lastFocus.current.focus === 'function' ) {
				lastFocus.current.focus();
			}
		}, [] );

		return el(
			Fragment,
			null,
			PluginMoreMenuItem ? el( PluginMoreMenuItem, { icon: downloadIcon, onClick: exportAsJson }, __( 'Export as JSON', 'blocks-starter-templates' ) ) : null,
			PluginMoreMenuItem ? el( PluginMoreMenuItem, { icon: downloadIcon, onClick: exportAsZip }, __( 'Export as ZIP (with images)', 'blocks-starter-templates' ) ) : null,
			slot
				? createPortal(
						el( Button, { variant: 'primary', className: 'bst-header-button', onClick: openPopup }, brandIcon, __( 'Starter Templates', 'blocks-starter-templates' ) ),
						slot
				  )
				: null,
			open ? createPortal( el( Popup, { onClose: closePopup, initial: initial } ), document.body ) : null
		);
	}

	if ( PAGE ) {
		const root = document.getElementById( 'bst-templates-app' );
		if ( root ) {
			const app = el( Popup, { onClose: function () {} } );
			if ( typeof wp.element.createRoot === 'function' ) {
				wp.element.createRoot( root ).render( app );
			} else {
				wp.element.render( app, root );
			}
		}
	} else if ( registerPlugin ) {
		registerPlugin( 'blocks-starter-templates', { render: StarterTemplatesPlugin } );
	}
} )( window.wp );
