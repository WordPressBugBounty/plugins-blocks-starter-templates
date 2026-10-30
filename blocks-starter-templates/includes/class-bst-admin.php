<?php
/**
 * Admin pages: Welcome, Templates, Guides and PRO.
 *
 * @package BlocksStarterTemplates
 */

defined( 'ABSPATH' ) || exit;

/**
 * A top-level "Starter Templates" menu with pages that share one dark side panel. The pages only show information
 * and the template library; they save nothing. Starter Templates PRO adds its License page (filter bst_admin_pages).
 */
final class BST_Admin {

	const SLUG = 'blocks-starter-templates';

	/**
	 * Content from data/admin.php.
	 *
	 * @var array|null
	 */
	private static $data = null;

	/**
	 * Pages added by other plugins (filter bst_admin_pages), validated.
	 *
	 * @var array|null
	 */
	private static $extra = null;

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_init', array( __CLASS__, 'activation_redirect' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( BST_FILE ), array( __CLASS__, 'action_links' ) );
	}

	/**
	 * Activation of the plugin (register_activation_hook): the next admin page opens the template library, once.
	 *
	 * @param bool $network_wide Activated for the whole network.
	 */
	public static function activated( $network_wide = false ) {
		if ( ! $network_wide ) {
			set_transient( 'bst_activation_redirect', get_current_user_id(), 60 );
		}
	}

	/**
	 * Sends the user who activated the plugin to the library – not when several plugins were activated at once,
	 * and not in AJAX, cron, the network admin or for users who cannot use the page.
	 */
	public static function activation_redirect() {
		$user = get_transient( 'bst_activation_redirect' );
		if ( false === $user ) {
			return;
		}
		if ( (int) $user !== get_current_user_id() || wp_doing_ajax() || wp_doing_cron() || is_network_admin() ) {
			return;
		}
		delete_transient( 'bst_activation_redirect' );

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only reads which screen WordPress shows.
		if ( isset( $_GET['activate-multi'] ) || ! current_user_can( 'edit_posts' ) || ! self::post_types() ) {
			return;
		}
		wp_safe_redirect( admin_url( 'admin.php?page=' . self::SLUG . '-import' ) );
		exit;
	}

	/**
	 * Content of the pages.
	 *
	 * @return array
	 */
	private static function data() {
		if ( null === self::$data ) {
			$data       = include BST_PATH . 'data/admin.php';
			self::$data = is_array( $data ) ? $data : array();
		}
		return self::$data;
	}

	/**
	 * One address from data/admin.php.
	 *
	 * @param string $key Key in "urls".
	 * @return string
	 */
	private static function url( $key ) {
		$data = self::data();
		return isset( $data['urls'][ $key ] ) ? (string) $data['urls'][ $key ] : '';
	}

	/**
	 * Pages: slug => array( menu title, page title, icon ).
	 *
	 * @return array
	 */
	private static function pages() {
		$pages = array(
			self::SLUG             => array( __( 'Welcome', 'blocks-starter-templates' ), __( 'Welcome', 'blocks-starter-templates' ), 'home' ),
			self::SLUG . '-import' => array( __( 'Templates', 'blocks-starter-templates' ), __( 'Template library', 'blocks-starter-templates' ), 'template' ),
			self::SLUG . '-guides' => array( __( 'Guides', 'blocks-starter-templates' ), __( 'Guides', 'blocks-starter-templates' ), 'book' ),
		);
		foreach ( self::extra_pages() as $slug => $page ) {
			$pages[ $slug ] = array( $page['menu'], $page['title'], $page['icon'] );
		}
		$pages[ self::SLUG . '-pro' ] = array( self::has_pro() ? __( 'PRO', 'blocks-starter-templates' ) : __( 'Get PRO', 'blocks-starter-templates' ), __( 'Starter Templates PRO', 'blocks-starter-templates' ), 'star' );
		return $pages;
	}

	/**
	 * Pages that other plugins (Starter Templates PRO: license) add to the menu, with the same side panel.
	 *
	 * Filter "bst_admin_pages": array( 'blocks-starter-templates-<name>' => array( 'menu' => menu title, 'title' =>
	 * page title, 'callback' => renders the content, 'capability' => who may open it (default manage_options),
	 * 'icon' => one of the icons of self::icon() ) ).
	 *
	 * @return array
	 */
	private static function extra_pages() {
		if ( null === self::$extra ) {
			self::$extra = array();
			$raw         = apply_filters( 'bst_admin_pages', array() );
			foreach ( is_array( $raw ) ? $raw : array() as $slug => $page ) {
				$slug = sanitize_key( $slug );
				if ( 0 !== strpos( $slug, self::SLUG . '-' ) || ! is_array( $page ) || empty( $page['menu'] ) || ! isset( $page['callback'] ) || ! is_callable( $page['callback'] ) ) {
					continue;
				}
				if ( in_array( $slug, array( self::SLUG . '-import', self::SLUG . '-guides', self::SLUG . '-pro' ), true ) ) {
					continue;
				}
				self::$extra[ $slug ] = array(
					'menu'       => (string) $page['menu'],
					'title'      => isset( $page['title'] ) ? (string) $page['title'] : (string) $page['menu'],
					'callback'   => $page['callback'],
					'capability' => isset( $page['capability'] ) ? (string) $page['capability'] : 'manage_options',
					'icon'       => isset( $page['icon'] ) ? sanitize_key( $page['icon'] ) : 'key',
				);
			}
		}
		return self::$extra;
	}

	/**
	 * Capability needed for a page.
	 *
	 * @param string $slug Page slug.
	 * @return string
	 */
	private static function capability( $slug ) {
		$extra = self::extra_pages();
		return isset( $extra[ $slug ] ) ? $extra[ $slug ]['capability'] : 'edit_posts';
	}

	/**
	 * Whether Starter Templates PRO is active with an active license.
	 *
	 * @return bool
	 */
	private static function has_pro() {
		return BST_License::is_active();
	}

	/**
	 * Whether the PRO plugin is active (with or without a license).
	 *
	 * @return bool
	 */
	private static function pro_installed() {
		return BST_License::STATE_NONE !== BST_License::state();
	}

	/**
	 * Admin menu.
	 */
	public static function menu() {
		$icon = 'data:image/svg+xml;base64,' . base64_encode( // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode -- The menu icon must be a data URI.
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path fill="black" d="M3 2h6v7H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm8 0h6a1 1 0 0 1 1 1v3h-7V2Zm0 6h7v9a1 1 0 0 1-1 1h-6V8Zm-9 3h7v7H3a1 1 0 0 1-1-1v-6Z"/></svg>'
		);

		add_menu_page( __( 'Starter Templates', 'blocks-starter-templates' ), __( 'Starter Templates', 'blocks-starter-templates' ), 'edit_posts', self::SLUG, array( __CLASS__, 'render' ), $icon, 59 );

		foreach ( self::pages() as $slug => $titles ) {
			$menu_title = $titles[0];
			if ( self::SLUG . '-pro' === $slug && ! self::has_pro() ) {
				$menu_title = '<span class="bst-menu-upgrade">' . esc_html( $titles[0] ) . '</span>';
			}
			add_submenu_page( self::SLUG, $titles[1] . ' ‹ ' . __( 'Starter Templates', 'blocks-starter-templates' ), $menu_title, self::capability( $slug ), $slug, array( __CLASS__, 'render' ) );
		}
	}

	/**
	 * Style of the "Get PRO" item in the admin menu; the menu is on every admin page.
	 */
	private static function menu_style() {
		if ( self::has_pro() ) {
			return;
		}
		wp_register_style( 'bst-menu', false, array(), BST_VERSION );
		wp_enqueue_style( 'bst-menu' );
		wp_add_inline_style(
			'bst-menu',
			'#adminmenu .bst-menu-upgrade{color:#fbbf24;font-weight:600}'
			. '#adminmenu a:hover .bst-menu-upgrade,#adminmenu a:focus .bst-menu-upgrade{color:#fcd34d}'
		);
	}

	/**
	 * Styles and scripts of the pages.
	 *
	 * @param string $hook Current admin page.
	 */
	public static function assets( $hook ) {
		self::menu_style();

		if ( false === strpos( (string) $hook, self::SLUG ) ) {
			return;
		}
		wp_enqueue_style( 'bst-admin', BST_URL . 'assets/css/admin.css', array(), BST_Plugin::ver( 'assets/css/admin.css' ) );

		if ( self::SLUG . '-import' !== self::current() || ! self::post_types() ) {
			return;
		}

		// The same library window as in the editor, as a page: only templates, "Import" creates a new draft.
		wp_enqueue_style( 'bst-library', BST_URL . 'assets/css/library.css', array( 'wp-components' ), BST_Plugin::ver( 'assets/css/library.css' ) );
		wp_enqueue_script(
			'bst-library',
			BST_URL . 'assets/js/library.js',
			array( 'wp-api-fetch', 'wp-blocks', 'wp-components', 'wp-data', 'wp-element', 'wp-i18n', 'wp-url' ),
			BST_Plugin::ver( 'assets/js/library.js' ),
			true
		);
		wp_localize_script(
			'bst-library',
			'bstData',
			array_merge(
				BST_Editor::data(),
				array(
					'adminPage' => true,
					'postTypes' => self::post_types(),
					'editUrl'   => esc_url_raw( admin_url( 'post.php?action=edit&post=' ) ),
				)
			)
		);
		wp_set_script_translations( 'bst-library', 'blocks-starter-templates' );
	}

	/**
	 * Post types a template can be imported into (pages first), for the current user.
	 *
	 * @return array List of array( slug, label, restBase ).
	 */
	private static function post_types() {
		$list = array();
		foreach ( array( 'page', 'post' ) as $slug ) {
			$object = get_post_type_object( $slug );
			if ( ! $object || ! current_user_can( $object->cap->create_posts ) || ! use_block_editor_for_post_type( $slug ) ) {
				continue;
			}
			$list[] = array(
				'slug'     => $slug,
				'label'    => $object->labels->singular_name,
				'restBase' => $object->rest_base ? $object->rest_base : $slug . 's',
			);
		}
		return $list;
	}

	/**
	 * Links under the plugin name on the Plugins screen.
	 *
	 * @param array $links Links.
	 * @return array
	 */
	public static function action_links( $links ) {
		$own = array(
			'<a href="' . esc_url( admin_url( 'admin.php?page=' . self::SLUG . '-import' ) ) . '">' . esc_html__( 'Templates', 'blocks-starter-templates' ) . '</a>',
			'<a href="' . esc_url( self::url( 'docs' ) ) . '" target="_blank" rel="noopener noreferrer">' . esc_html__( 'Guides', 'blocks-starter-templates' ) . '</a>',
		);
		if ( ! self::has_pro() ) {
			$own[] = '<a style="color:#b45309;font-weight:600" href="' . esc_url( admin_url( 'admin.php?page=' . self::SLUG . '-pro' ) ) . '">' . esc_html__( 'Get PRO', 'blocks-starter-templates' ) . '</a>';
		}
		return array_merge( $own, $links );
	}

	/**
	 * Current page slug.
	 *
	 * @return string
	 */
	private static function current() {
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : self::SLUG; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only selects which information page to show.
		return array_key_exists( $page, self::pages() ) ? $page : self::SLUG;
	}

	/**
	 * Renders the current page: the side panel and the content.
	 */
	public static function render() {
		$page = self::current();

		if ( ! current_user_can( self::capability( $page ) ) ) {
			return;
		}
		$extra = self::extra_pages();

		// Notices of WordPress and other plugins are moved after .wp-header-end, above the side panel and the content.
		echo '<div class="wrap bst-wrap">';
		echo '<h1 class="screen-reader-text">' . esc_html( self::pages()[ $page ][1] ) . '</h1>';
		echo '<hr class="wp-header-end">';
		echo '<div class="bst-admin">';
		self::sidebar( $page );
		echo '<main class="bst-admin__main bst-admin__main--' . esc_attr( '' === substr( $page, strlen( self::SLUG ) + 1 ) ? 'welcome' : substr( $page, strlen( self::SLUG ) + 1 ) ) . '">';

		if ( isset( $extra[ $page ] ) ) {
			call_user_func( $extra[ $page ]['callback'] );
		} else {
			switch ( $page ) {
				case self::SLUG . '-import':
					self::page_import();
					break;
				case self::SLUG . '-guides':
					self::page_guides();
					break;
				case self::SLUG . '-pro':
					self::page_pro();
					break;
				default:
					self::page_welcome();
			}
		}

		echo '</main></div></div>';
	}

	/**
	 * Dark side panel: logo, the pages and the version.
	 *
	 * @param string $page Current page.
	 */
	private static function sidebar( $page ) {
		?>
		<aside class="bst-admin__side">
			<div class="bst-admin__brand">
				<img src="<?php echo esc_url( BST_URL . 'assets/images/logo.svg' ); ?>" alt="" width="36" height="36">
				<div>
					<p class="bst-admin__name"><?php esc_html_e( 'Starter Templates', 'blocks-starter-templates' ); ?></p>
					<p class="bst-admin__version">
						<?php
						/* translators: %s: version number. */
						echo esc_html( sprintf( __( 'Version %s', 'blocks-starter-templates' ), BST_VERSION ) );
						?>
					</p>
				</div>
			</div>
			<nav class="bst-admin__nav" aria-label="<?php esc_attr_e( 'Starter Templates pages', 'blocks-starter-templates' ); ?>">
				<?php foreach ( self::pages() as $slug => $titles ) : ?>
					<?php
					if ( ! current_user_can( self::capability( $slug ) ) ) {
						continue;
					}
					$classes = 'bst-admin__link' . ( $slug === $page ? ' is-active' : '' ) . ( self::SLUG . '-pro' === $slug && ! self::has_pro() ? ' bst-admin__link--pro' : '' );
					?>
					<a class="<?php echo esc_attr( $classes ); ?>" href="<?php echo esc_url( admin_url( 'admin.php?page=' . $slug ) ); ?>"<?php echo $slug === $page ? ' aria-current="page"' : ''; ?>>
						<?php self::the_icon( $titles[2] ); ?>
						<span><?php echo esc_html( $titles[0] ); ?></span>
					</a>
				<?php endforeach; ?>
			</nav>
			<div class="bst-admin__foot">
				<a href="<?php echo esc_url( self::url( 'docs' ) ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'Documentation', 'blocks-starter-templates' ); ?></a>
				<a href="<?php echo esc_url( self::url( 'support' ) ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'Support', 'blocks-starter-templates' ); ?></a>
			</div>
		</aside>
		<?php
	}

	/**
	 * Small inline icon.
	 *
	 * @param string $name Icon name.
	 * @return string SVG markup (static, safe).
	 */
	private static function icon( $name ) {
		$paths = array(
			'home'     => 'M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10',
			'template' => 'M4 4h7v7H4V4Zm9 0h7v4h-7V4Zm0 6h7v10h-7V10ZM4 13h7v7H4v-7Z',
			'section'  => 'M4 5h16v5H4V5Zm0 9h16v5H4v-5Z',
			'preset'   => 'M12 3l2.6 5.6L20 9.3l-4 4 1 5.7-5-2.8-5 2.8 1-5.7-4-4 5.4-.7L12 3Z',
			'book'     => 'M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm0 13a3 3 0 0 1 3-3h9',
			'star'     => 'M12 3l2.6 5.6L20 9.3l-4 4 1 5.7-5-2.8-5 2.8 1-5.7-4-4 5.4-.7L12 3Z',
			'key'      => 'M14 10a4 4 0 1 0-3.5 4L9 15.5V18H6.5v2.5H4V18l6-6a4 4 0 0 0 4-2Zm2-2h.01',
			'flag'     => 'M5 21V4h9l1 2h5v10h-7l-1-2H7v7H5Z',
			'export'   => 'M12 15V3m0 0 4 4m-4-4L8 7M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
			'cart'     => 'M7 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM3 3h2l2.7 10.6a2 2 0 0 0 2 1.4h7.6a2 2 0 0 0 1.9-1.4L21 7H6.2',
			'help'     => 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 15h.01M12 13.5c0-2 2.5-2.2 2.5-4.3a2.5 2.5 0 0 0-5 0',
			'check'    => 'M5 12.5l4.5 4.5L19 7.5',
			'arrow'    => 'M5 12h14m-5-5 5 5-5 5',
		);
		$path = isset( $paths[ $name ] ) ? $paths[ $name ] : $paths['template'];

		return '<svg class="bst-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="' . esc_attr( $path ) . '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
	}

	/**
	 * Echoes an icon.
	 *
	 * @param string $name Icon name.
	 */
	private static function the_icon( $name ) {
		echo wp_kses(
			self::icon( $name ),
			array(
				'svg'  => array(
					'class'       => true,
					'viewbox'     => true,
					'width'       => true,
					'height'      => true,
					'aria-hidden' => true,
					'focusable'   => true,
				),
				'path' => array(
					'd'               => true,
					'fill'            => true,
					'stroke'          => true,
					'stroke-width'    => true,
					'stroke-linecap'  => true,
					'stroke-linejoin' => true,
				),
			)
		);
	}

	/**
	 * Numbers of the library: free items, or all of them with PRO.
	 *
	 * @return array array( templates, sections, presets, pro ) counts.
	 */
	private static function counts() {
		$out = array(
			'templates' => 0,
			'sections'  => 0,
			'presets'   => 0,
			'pro'       => 0,
		);
		$lists = array(
			'templates' => BST_Library::all(),
			'sections'  => BST_Library::sections( 'sections' ),
			'presets'   => BST_Library::sections( 'presets' ),
		);
		foreach ( $lists as $key => $items ) {
			foreach ( $items as $item ) {
				if ( empty( $item['premium'] ) || self::pro_installed() ) {
					$out[ $key ]++;
				}
				if ( ! empty( $item['premium'] ) ) {
					$out['pro']++;
				}
			}
		}
		return $out;
	}

	/**
	 * A few template pictures for the Welcome page.
	 *
	 * @param int  $limit   Number of pictures.
	 * @param bool $premium Only PRO templates.
	 * @return array List of array( name, image ).
	 */
	private static function showcase( $limit, $premium = false ) {
		$out = array();
		foreach ( BST_Library::public_list() as $template ) {
			if ( $premium !== (bool) $template['premium'] || '' === $template['image'] ) {
				continue;
			}
			$out[] = array( $template['name'], $template['image'] );
			if ( count( $out ) >= $limit ) {
				break;
			}
		}
		return $out;
	}

	/**
	 * Welcome page.
	 */
	private static function page_welcome() {
		$counts  = self::counts();
		$library = admin_url( 'admin.php?page=' . self::SLUG . '-import' );
		$editor  = admin_url( 'post-new.php?post_type=page' );
		?>
		<section class="bst-hero">
			<div class="bst-hero__text">
				<p class="bst-eyebrow"><?php esc_html_e( 'Starter templates for the block editor', 'blocks-starter-templates' ); ?></p>
				<h2><?php esc_html_e( 'A finished website in a few clicks', 'blocks-starter-templates' ); ?></h2>
				<p><?php esc_html_e( 'Pick a template made only with WordPress blocks, import the pages you need and change the texts and pictures. Single sections go right into the page you are editing.', 'blocks-starter-templates' ); ?></p>
				<div class="bst-hero__buttons">
					<?php if ( self::post_types() ) : ?>
						<a class="bst-button bst-button--accent" href="<?php echo esc_url( $library ); ?>"><?php esc_html_e( 'Browse templates', 'blocks-starter-templates' ); ?></a>
					<?php endif; ?>
					<a class="bst-button bst-button--ghost" href="<?php echo esc_url( $editor ); ?>"><?php esc_html_e( 'Create a page', 'blocks-starter-templates' ); ?></a>
				</div>
				<ul class="bst-stats">
					<li><strong><?php echo esc_html( number_format_i18n( $counts['templates'] ) ); ?></strong><span><?php esc_html_e( 'Templates', 'blocks-starter-templates' ); ?></span></li>
					<li><strong><?php echo esc_html( number_format_i18n( $counts['sections'] ) ); ?></strong><span><?php esc_html_e( 'Sections', 'blocks-starter-templates' ); ?></span></li>
					<?php if ( $counts['presets'] ) : // Presets come with the library later; no "0 Presets". ?>
						<li><strong><?php echo esc_html( number_format_i18n( $counts['presets'] ) ); ?></strong><span><?php esc_html_e( 'Presets', 'blocks-starter-templates' ); ?></span></li>
					<?php endif; ?>
				</ul>
			</div>
			<div class="bst-hero__shots" aria-hidden="true">
				<?php foreach ( self::showcase( 3 ) as $shot ) : ?>
					<img src="<?php echo esc_url( $shot[1] ); ?>" alt="" loading="lazy">
				<?php endforeach; ?>
			</div>
		</section>

		<div class="bst-columns">
			<div class="bst-main">
				<section class="bst-box">
					<h2><?php esc_html_e( 'Three ways to use the library', 'blocks-starter-templates' ); ?></h2>
					<ol class="bst-ways">
						<li>
							<?php self::the_icon( 'template' ); ?>
							<div>
								<strong><?php esc_html_e( 'Templates', 'blocks-starter-templates' ); ?></strong>
								<span><?php esc_html_e( 'Whole websites: a homepage and pages such as About, Services or Contact. Each page is imported as a new draft.', 'blocks-starter-templates' ); ?></span>
							</div>
						</li>
						<li>
							<?php self::the_icon( 'section' ); ?>
							<div>
								<strong><?php esc_html_e( 'Sections', 'blocks-starter-templates' ); ?></strong>
								<span><?php esc_html_e( 'Hero, features, pricing, team, FAQ and more: in the editor, click "Starter Templates" in the toolbar and insert one where you are editing.', 'blocks-starter-templates' ); ?></span>
							</div>
						</li>
						<li>
							<?php self::the_icon( 'export' ); ?>
							<div>
								<strong><?php esc_html_e( 'Export and import', 'blocks-starter-templates' ); ?></strong>
								<span><?php esc_html_e( 'Save any page as a JSON file (or a ZIP with its images) and import it on another site.', 'blocks-starter-templates' ); ?></span>
							</div>
						</li>
					</ol>
				</section>
				<?php do_action( 'bst_admin_welcome_main' ); ?>
			</div>

			<div class="bst-side">
				<?php self::pro_box( $counts['pro'] ); ?>
				<?php do_action( 'bst_admin_welcome_side' ); ?>
				<section class="bst-box">
					<h2><?php esc_html_e( 'Need help?', 'blocks-starter-templates' ); ?></h2>
					<ul class="bst-list">
						<li><a href="<?php echo esc_url( self::url( 'docs' ) ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'Documentation', 'blocks-starter-templates' ); ?></a></li>
						<li><a href="<?php echo esc_url( self::url( 'docs' ) . 'faq/' ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'Frequently asked questions', 'blocks-starter-templates' ); ?></a></li>
						<li><a href="<?php echo esc_url( self::url( 'support' ) ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'Support forum', 'blocks-starter-templates' ); ?></a></li>
					</ul>
				</section>
				<section class="bst-box">
					<h2><?php esc_html_e( 'Do you like the templates?', 'blocks-starter-templates' ); ?></h2>
					<p><?php esc_html_e( 'A short review on WordPress.org helps others find the plugin.', 'blocks-starter-templates' ); ?></p>
					<a class="bst-button bst-button--small" href="<?php echo esc_url( self::url( 'review' ) ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'Write a review', 'blocks-starter-templates' ); ?></a>
				</section>
			</div>
		</div>
		<?php
	}

	/**
	 * Small PRO box (Welcome page), only without an active PRO.
	 *
	 * @param int $count Number of PRO templates, sections and presets.
	 */
	private static function pro_box( $count ) {
		if ( self::has_pro() || ! $count ) {
			return;
		}
		$shots = self::showcase( 1, true );
		?>
		<aside class="bst-box bst-probox">
			<?php if ( $shots ) : ?>
				<img class="bst-probox__img" src="<?php echo esc_url( $shots[0][1] ); ?>" alt="" loading="lazy">
			<?php endif; ?>
			<span class="bst-badge"><?php esc_html_e( 'PRO', 'blocks-starter-templates' ); ?></span>
			<h2>
				<?php
				/* translators: %d: number of PRO templates, sections and presets. */
				echo esc_html( sprintf( _n( '%d more design in PRO', '%d more designs in PRO', $count, 'blocks-starter-templates' ), $count ) );
				?>
			</h2>
			<p><?php esc_html_e( 'Business, restaurant, wedding, photography, landing page and WooCommerce store templates.', 'blocks-starter-templates' ); ?></p>
			<a class="bst-button bst-button--pro" href="<?php echo esc_url( admin_url( 'admin.php?page=' . self::SLUG . '-pro' ) ); ?>"><?php esc_html_e( 'See what is in PRO', 'blocks-starter-templates' ); ?></a>
		</aside>
		<?php
	}

	/**
	 * Templates page: the library window of the editor, rendered by assets/js/library.js.
	 */
	private static function page_import() {
		if ( ! self::post_types() ) {
			echo '<div class="bst-box"><p>' . esc_html__( 'You cannot create posts or pages, or the block editor is turned off for them.', 'blocks-starter-templates' ) . '</p></div>';
			return;
		}
		?>
		<div id="bst-templates-app" class="bst-templates-app">
			<p class="bst-templates-app__loading"><?php esc_html_e( 'Loading templates…', 'blocks-starter-templates' ); ?></p>
		</div>
		<noscript><div class="bst-box"><p><?php esc_html_e( 'The template library needs JavaScript.', 'blocks-starter-templates' ); ?></p></div></noscript>
		<?php
	}

	/**
	 * Guides page.
	 */
	private static function page_guides() {
		$data = self::data();
		?>
		<div class="bst-intro">
			<h2><?php esc_html_e( 'Guides', 'blocks-starter-templates' ); ?></h2>
			<p><?php esc_html_e( 'Step-by-step guides with pictures. They open on wp-fse.com in a new tab.', 'blocks-starter-templates' ); ?></p>
		</div>
		<div class="bst-boxes">
			<?php foreach ( (array) apply_filters( 'bst_admin_guides', $data['guides'] ) as $group ) : ?>
				<section class="bst-box bst-guide">
					<h3><?php self::the_icon( $group['icon'] ); ?><?php echo esc_html( $group['title'] ); ?></h3>
					<ul class="bst-list">
						<?php foreach ( $group['links'] as $link ) : ?>
							<li><a href="<?php echo esc_url( $link[1] ); ?>" target="_blank" rel="noopener noreferrer"><?php echo esc_html( $link[0] ); ?></a></li>
						<?php endforeach; ?>
					</ul>
				</section>
			<?php endforeach; ?>
		</div>
		<?php
	}

	/**
	 * Starter Templates PRO page.
	 */
	private static function page_pro() {
		$state  = BST_License::state();
		$action = BST_License::action();
		$counts = self::counts();
		?>
		<section class="bst-hero bst-hero--pro">
			<div class="bst-hero__text">
				<span class="bst-badge"><?php esc_html_e( 'PRO', 'blocks-starter-templates' ); ?></span>
				<?php if ( BST_License::STATE_ACTIVE === $state ) : ?>
					<h2><?php esc_html_e( 'Starter Templates PRO is active', 'blocks-starter-templates' ); ?></h2>
					<p><?php esc_html_e( 'Thank you! Every premium template, section and preset is ready to import.', 'blocks-starter-templates' ); ?></p>
					<div class="bst-hero__buttons">
						<a class="bst-button bst-button--accent" href="<?php echo esc_url( admin_url( 'admin.php?page=' . self::SLUG . '-import' ) ); ?>"><?php esc_html_e( 'Browse templates', 'blocks-starter-templates' ); ?></a>
					</div>
				<?php else : ?>
					<h2>
						<?php
						/* translators: %d: number of PRO templates, sections and presets. */
						echo esc_html( sprintf( __( '%d premium designs for every kind of website', 'blocks-starter-templates' ), $counts['pro'] ) );
						?>
					</h2>
					<p><?php esc_html_e( 'Starter Templates PRO unlocks the premium templates of the library: businesses, restaurants, weddings, photographers, product landing pages and WooCommerce stores, with new designs added over time.', 'blocks-starter-templates' ); ?></p>
					<div class="bst-hero__buttons">
						<a class="bst-button bst-button--pro" href="<?php echo esc_url( 'buy' === $action['type'] ? self::url( 'pricing' ) : $action['url'] ); ?>"<?php echo 'buy' === $action['type'] ? ' target="_blank" rel="noopener noreferrer"' : ''; ?>>
							<?php
							if ( 'activate' === $action['type'] ) {
								esc_html_e( 'Activate License', 'blocks-starter-templates' );
							} elseif ( 'renew' === $action['type'] ) {
								esc_html_e( 'Renew License', 'blocks-starter-templates' );
							} else {
								esc_html_e( 'Get Starter Templates PRO', 'blocks-starter-templates' );
							}
							?>
						</a>
						<a class="bst-button bst-button--ghost" href="<?php echo esc_url( self::url( 'demos' ) ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'View live demos', 'blocks-starter-templates' ); ?></a>
					</div>
				<?php endif; ?>
				<ul class="bst-checks">
					<li><?php self::the_icon( 'check' ); ?><?php esc_html_e( 'Premium templates, sections and presets', 'blocks-starter-templates' ); ?></li>
					<li><?php self::the_icon( 'check' ); ?><?php esc_html_e( 'Only WordPress blocks, no page builder', 'blocks-starter-templates' ); ?></li>
					<li><?php self::the_icon( 'check' ); ?><?php esc_html_e( 'New designs without updating the plugin', 'blocks-starter-templates' ); ?></li>
					<li><?php self::the_icon( 'check' ); ?><?php esc_html_e( 'Updates and support', 'blocks-starter-templates' ); ?></li>
				</ul>
			</div>
		</section>

		<?php do_action( 'bst_admin_pro_page' ); ?>

		<?php $shots = self::showcase( 12, true ); ?>
		<?php if ( $shots ) : ?>
			<section class="bst-gallery-wrap">
				<h2><?php esc_html_e( 'Premium templates', 'blocks-starter-templates' ); ?></h2>
				<div class="bst-gallery">
					<?php foreach ( $shots as $shot ) : ?>
						<figure class="bst-shot">
							<img src="<?php echo esc_url( $shot[1] ); ?>" alt="" loading="lazy">
							<figcaption><?php echo esc_html( $shot[0] ); ?></figcaption>
						</figure>
					<?php endforeach; ?>
				</div>
			</section>
		<?php endif; ?>
		<?php
	}
}
