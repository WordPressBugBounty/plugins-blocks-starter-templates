<?php
/**
 * Block Editor integration.
 *
 * @package BlocksStarterTemplates
 */

defined( 'ABSPATH' ) || exit;

/**
 * Loads the editor script and styles.
 */
final class BST_Editor {

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'enqueue_block_editor_assets', array( __CLASS__, 'enqueue' ) );
	}

	/**
	 * Enqueues assets, only in the post editor and only for users who can edit posts.
	 */
	public static function enqueue() {
		if ( ! current_user_can( 'edit_posts' ) ) {
			return;
		}

		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen || 'post' !== $screen->base ) {
			return;
		}

		wp_enqueue_style(
			'bst-library',
			BST_URL . 'assets/css/library.css',
			array(),
			BST_Plugin::ver( 'assets/css/library.css' )
		);

		wp_enqueue_script(
			'bst-library',
			BST_URL . 'assets/js/library.js',
			array(
				'wp-api-fetch',
				'wp-blocks',
				'wp-components',
				'wp-data',
				'wp-edit-post',
				'wp-editor',
				'wp-element',
				'wp-i18n',
				'wp-plugins',
				'wp-url',
			),
			BST_Plugin::ver( 'assets/js/library.js' ),
			true
		);

		wp_localize_script( 'bst-library', 'bstData', self::data() );

		wp_set_script_translations( 'bst-library', 'blocks-starter-templates' );
	}

	/**
	 * Data for the script (the editor and the Starter Templates > Templates admin page).
	 *
	 * @return array
	 */
	public static function data() {
		return array(
			'pluginName'    => __( 'Starter Templates', 'blocks-starter-templates' ),
			'caps'          => BST_Installer::capabilities(),
			'pluginsUrl'    => esc_url_raw( admin_url( 'plugin-install.php' ) ),
			'themesUrl'     => esc_url_raw( admin_url( 'theme-install.php' ) ),
			'logo'          => esc_url( add_query_arg( 'ver', BST_Plugin::ver( 'assets/images/logo.svg' ), BST_URL . 'assets/images/logo.svg' ) ),
			'pageTemplates' => self::page_templates(),
			// The Presets tab is shown once the library has presets.
			'hasPresets'    => (bool) BST_Library::sections( 'presets' ),
		);
	}

	/**
	 * Page templates of the active theme a template can be imported with, per post type: "" is the default
	 * template; "canvas" marks templates without the theme header and footer.
	 *
	 * @return array post type => list of array( slug, title, canvas ).
	 */
	public static function page_templates() {
		$out = array();
		foreach ( array( 'page', 'post' ) as $type ) {
			$list = array(
				array(
					'slug'   => '',
					'title'  => __( 'Default template', 'blocks-starter-templates' ),
					'canvas' => false,
				),
			);
			foreach ( wp_get_theme()->get_page_templates( null, $type ) as $slug => $title ) {
				$list[] = array(
					'slug'   => (string) $slug,
					'title'  => wp_strip_all_tags( (string) $title ),
					'canvas' => 1 === preg_match( '/canvas|blank|no[-_ ]?header/i', $slug . ' ' . $title ),
				);
			}
			$out[ $type ] = $list;
		}
		return $out;
	}
}
