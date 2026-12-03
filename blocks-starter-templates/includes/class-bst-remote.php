<?php
/**
 * The library on wp-fse.com: new designs without an update of the plugin.
 *
 * - The public list of the library (twice a day; the last good copy is kept, so a site without a connection still has
 *   it) adds the free templates and sections the plugin does not bundle yet, the previews of new designs, and the
 *   current PRO list as locked teasers while Starter Templates PRO is not installed.
 * - The file of such a free template or section is loaded when it is imported or inserted, no license needed, and
 *   compared with the checksum of the list. The bundled files always win, and a site without a connection works
 *   with them as before.
 *
 * External service: wp-fse.com (see "External services" in readme.txt). Only the list and the files are requested;
 * the request carries the plugin version and the site address in the user agent (as WordPress does for updates).
 *
 * @package BlocksStarterTemplates
 */

defined( 'ABSPATH' ) || exit;

/**
 * Remote library of the free plugin.
 */
class BST_Remote {

	const URL    = 'https://wp-fse.com/wp-json/bst-library/v1/';
	const OPTION = 'bst_remote_index';
	const CHECK  = 'bst_remote_checked';

	/**
	 * Index of this request.
	 *
	 * @var array|null|false
	 */
	private static $index = false;

	/**
	 * Hooks (the lists are filtered before Starter Templates PRO adds its own entries).
	 */
	public static function init() {
		add_filter( 'bst_list', array( __CLASS__, 'add_templates' ), 5 );
		add_filter( 'bst_sections', array( __CLASS__, 'add_sections' ), 5 );
		add_filter( 'bst_previews', array( __CLASS__, 'add_previews' ), 5 );
	}

	/**
	 * Base URL of the library (constant BST_LIBRARY_URL or filter bst_library_url, e.g. for a local copy).
	 *
	 * @return string
	 */
	public static function base() {
		return trailingslashit( (string) apply_filters( 'bst_library_url', defined( 'BST_LIBRARY_URL' ) ? BST_LIBRARY_URL : self::URL ) );
	}

	/**
	 * GET a URL of the library (a fixed address, not one from a user).
	 *
	 * @param string $url     URL.
	 * @param int    $timeout Seconds.
	 * @return array|WP_Error
	 */
	private static function get( $url, $timeout ) {
		return wp_remote_get( $url, array( 'timeout' => $timeout, 'user-agent' => 'BlocksStarterTemplates/' . BST_VERSION . '; ' . home_url( '/' ) ) );
	}

	/**
	 * The list of the library: refreshed twice a day (once an hour after a failure); the last good copy otherwise.
	 *
	 * @return array|null
	 */
	public static function index( $refresh = false ) {
		if ( false !== self::$index && ! $refresh ) {
			return self::$index;
		}
		$last = self::unpack( get_site_option( self::OPTION ) );

		if ( $refresh || false === get_site_transient( self::CHECK ) ) {
			// Mark the check first: a slow or missing connection is tried again only an hour later.
			set_site_transient( self::CHECK, 0, HOUR_IN_SECONDS );
			$response = self::get( self::base() . 'list', 8 );
			$data     = ! is_wp_error( $response ) && 200 === (int) wp_remote_retrieve_response_code( $response ) ? json_decode( (string) wp_remote_retrieve_body( $response ), true ) : null;
			if ( is_array( $data ) && 'bst-library/v1' === ( $data['schema'] ?? '' ) && isset( $data['hashes'] ) ) {
				$last = array(
					'free'      => array(
						'templates' => (array) ( $data['free']['templates'] ?? array() ),
						'sections'  => (array) ( $data['free']['sections'] ?? array() ),
					),
					'templates' => (array) ( $data['templates'] ?? array() ),
					'sections'  => (array) ( $data['sections'] ?? array() ),
					'previews'  => (array) ( $data['previews'] ?? array() ),
					'hashes'    => (array) $data['hashes'],
					'loaded'    => time(),
				);
				// The list changes with every load ("loaded"), so false means the database refused it (too big for
				// max_allowed_packet, …): it is used for this request and loaded again in an hour.
				if ( update_site_option( self::OPTION, self::pack( $last ) ) ) {
					set_site_transient( self::CHECK, 1, 12 * HOUR_IN_SECONDS );
				}
			}
		}
		self::$index = $last;
		return $last;
	}

	/**
	 * The list as stored: compressed JSON (the plain array is over 1 MB, more than max_allowed_packet of some
	 * servers), or the array where zlib is missing.
	 *
	 * @param array $index List.
	 * @return array|string
	 */
	private static function pack( $index ) {
		$json = function_exists( 'gzdeflate' ) ? wp_json_encode( $index ) : false;
		$gz   = $json ? gzdeflate( $json, 6 ) : false;
		return false !== $gz ? 'gz:' . base64_encode( $gz ) : $index; // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode -- Binary data in an option.
	}

	/**
	 * The stored list (also the plain array of version 2.0.0), or null.
	 *
	 * @param mixed $value Option value.
	 * @return array|null
	 */
	private static function unpack( $value ) {
		if ( is_string( $value ) && 0 === strpos( $value, 'gz:' ) && function_exists( 'gzinflate' ) ) {
			$json  = gzinflate( (string) base64_decode( substr( $value, 3 ) ) ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_decode -- See pack().
			$value = false !== $json ? json_decode( $json, true ) : null;
		}
		return is_array( $value ) ? $value : null;
	}

	/**
	 * Entries of the remote list that the plugin does not bundle (by file name).
	 *
	 * @param string $type     "templates" or "sections".
	 * @param array  $bundled  Raw bundled entries.
	 * @return array
	 */
	private static function missing( $type, $bundled ) {
		$index = self::index();
		if ( ! $index || empty( $index['free'][ $type ] ) ) {
			return array();
		}
		$have = array();
		foreach ( (array) $bundled as $entry ) {
			if ( is_array( $entry ) && ! empty( $entry['file'] ) ) {
				$have[ $entry['file'] ] = true;
			}
		}
		$out = array();
		foreach ( $index['free'][ $type ] as $entry ) {
			if ( is_array( $entry ) && ! empty( $entry['file'] ) && ! isset( $have[ $entry['file'] ] ) ) {
				$entry['premium'] = false;
				$entry['remote']  = true;
				$out[]            = $entry;
			}
		}
		return $out;
	}

	/**
	 * New free templates.
	 *
	 * @param array $list Entries.
	 * @return array
	 */
	public static function add_templates( $list ) {
		return array_merge( (array) $list, self::missing( 'templates', $list ) );
	}

	/**
	 * New free sections.
	 *
	 * @param array $list Entries.
	 * @return array
	 */
	public static function add_sections( $list ) {
		return array_merge( (array) $list, self::missing( 'sections', $list ) );
	}

	/**
	 * Previews of designs newer than the plugin; the bundled manifest wins.
	 *
	 * @param array $manifest path => array( v, w, h, lqip ).
	 * @return array
	 */
	public static function add_previews( $manifest ) {
		$index = self::index();
		foreach ( (array) ( $index['previews'] ?? array() ) as $key => $entry ) {
			if ( ! isset( $manifest[ $key ] ) && is_array( $entry ) && ! empty( $entry['v'] ) ) {
				$manifest[ $key ] = array_intersect_key( $entry, array_flip( array( 'v', 'w', 'h', 'lqip' ) ) );
			}
		}
		return $manifest;
	}

	/**
	 * The current PRO list as teasers (instead of the copy bundled in data/pro-*.php), or null.
	 *
	 * @param string $type "templates" or "sections".
	 * @return array|null
	 */
	public static function pro_teasers( $type ) {
		$index = self::index();
		return $index && ! empty( $index[ $type ] ) ? (array) $index[ $type ] : null;
	}

	/**
	 * The JSON text of a free file of the library, checked against the list (kept an hour for the pages of one
	 * template).
	 *
	 * @param string $type "templates" or "sections".
	 * @param string $file File name.
	 * @return string|WP_Error
	 */
	public static function file( $type, $file ) {
		if ( ! in_array( $type, array( 'templates', 'sections' ), true ) || 1 !== preg_match( '/^[a-z0-9][a-z0-9_-]{0,63}\.json$/', (string) $file ) ) {
			return new WP_Error( 'bst_remote_file', __( 'Unknown template file.', 'blocks-starter-templates' ), array( 'status' => 400 ) );
		}
		$rel   = 'free/' . $type . '/' . $file;
		$cache = 'bst_remote_' . md5( $rel );
		$hit   = get_site_transient( $cache );
		if ( is_string( $hit ) && '' !== $hit ) {
			return $hit;
		}
		$offline  = new WP_Error( 'bst_remote_offline', __( 'This template is loaded from the template library on wp-fse.com, which could not be reached from your server. Please try again later.', 'blocks-starter-templates' ), array( 'status' => 503 ) );
		$response = self::get( add_query_arg( 'path', $rel, self::base() . 'file' ), 20 );
		if ( is_wp_error( $response ) || 200 !== (int) wp_remote_retrieve_response_code( $response ) ) {
			return $offline;
		}
		$body  = (string) wp_remote_retrieve_body( $response );
		$index = self::index();
		$hash  = (string) ( $index['hashes'][ $rel ] ?? '' );
		if ( '' === $hash || ! hash_equals( $hash, hash( 'sha256', $body ) ) ) {
			$index = self::index( true ); // The library may be newer than our copy of the list.
			$hash  = (string) ( $index['hashes'][ $rel ] ?? '' );
		}
		if ( '' === $hash || ! hash_equals( $hash, hash( 'sha256', $body ) ) ) {
			return new WP_Error( 'bst_remote_checksum', __( 'The downloaded template is damaged. Please try again.', 'blocks-starter-templates' ), array( 'status' => 502 ) );
		}
		set_site_transient( $cache, $body, HOUR_IN_SECONDS );
		return $body;
	}
}
