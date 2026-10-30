<?php
/**
 * Shared helpers and the upgrade from version 1.x.
 *
 * @package BlocksStarterTemplates
 */

defined( 'ABSPATH' ) || exit;

/**
 * Asset versions and the one-time clean-up after the update from Blocks Starter Templates 1.x.
 */
final class BST_Plugin {

	/**
	 * Option with the version whose upgrade steps already ran.
	 */
	const VERSION_OPTION = 'bst_version';

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'admin_init', array( __CLASS__, 'maybe_upgrade' ) );
		add_action( 'admin_notices', array( __CLASS__, 'old_pro_notice' ) );
	}

	/**
	 * Starter Templates PRO 1.x cannot load the templates of the new library (and its updater never found its own
	 * updates), so its users are asked to install 2.0 from their account.
	 */
	public static function old_pro_notice() {
		if ( defined( 'BSTP_VERSION' ) || ! current_user_can( 'install_plugins' ) ) {
			return;
		}
		if ( ! function_exists( 'is_plugin_active' ) ) {
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
		}
		if ( ! is_plugin_active( 'starter-templates-pro/starter-templates-pro.php' ) ) {
			return;
		}
		printf(
			'<div class="notice notice-warning"><p>%s <a href="%s" target="_blank" rel="noopener noreferrer">%s</a></p></div>',
			esc_html__( 'Blocks Starter Templates 2.0 needs Starter Templates PRO 2.0 for the premium templates. Download the new version from your account on wp-fse.com and upload it in Plugins > Add New > Upload Plugin; your license key stays active.', 'blocks-starter-templates' ),
			esc_url( 'https://wp-fse.com/my-account/downloads/' ),
			esc_html__( 'Download Starter Templates PRO 2.0', 'blocks-starter-templates' )
		);
	}

	/**
	 * Asset version: the plugin version plus the file time, so browsers load a changed file
	 * even when the plugin version stays the same.
	 *
	 * @param string $file Path relative to the plugin folder.
	 * @return string
	 */
	public static function ver( $file ) {
		$path = BST_PATH . $file;
		$time = is_file( $path ) ? filemtime( $path ) : 0;

		return BST_VERSION . ( $time ? '.' . $time : '' );
	}

	/**
	 * Runs the upgrade steps once per version.
	 */
	public static function maybe_upgrade() {
		$done = (string) get_option( self::VERSION_OPTION, '' );
		if ( BST_VERSION === $done ) {
			return;
		}

		if ( '' === $done || version_compare( $done, '2.0.0', '<' ) ) {
			self::delete_v1_data();
		}

		update_option( self::VERSION_OPTION, BST_VERSION, false );
	}

	/**
	 * 1.x kept copies of the template lists of wp-fse.com in (site) options; 2.0 does not use them.
	 */
	public static function delete_v1_data() {
		global $wpdb;

		foreach ( array( 'wpst-block-templates-block-requests', 'wpst-block-templates-categories', 'wpst-block-templates-export-checksums', 'wpst-block-templates-export-checksums-latest', 'wpst-block-templates-export-checksums-time', 'wpst-block-templates-site-requests', 'wpst_block_templates_fresh_site', 'wpst-block-templates-batch-is-complete', 'wpst-block-templates-manual-sync-complete' ) as $option ) {
			delete_site_option( $option );
		}

		// Numbered pages of the lists: wpst-block-templates-sites-1, -blocks-2, wpst-block-templates_data-…
		$tables = array( $wpdb->options => 'option_name' );
		if ( is_multisite() ) {
			$tables[ $wpdb->sitemeta ] = 'meta_key';
		}
		foreach ( $tables as $table => $column ) {
			$names = $wpdb->get_col( $wpdb->prepare( "SELECT {$column} FROM {$table} WHERE {$column} LIKE %s OR {$column} LIKE %s OR {$column} LIKE %s", 'wpst-block-templates-sites-%', 'wpst-block-templates-blocks-%', 'wpst-block-templates\_data-%' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			foreach ( $names as $name ) {
				delete_site_option( $name );
				delete_option( $name );
			}
		}
	}
}
