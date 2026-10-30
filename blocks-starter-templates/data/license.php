<?php
/**
 * PRO plugin and license settings (filter: bst_license_config).
 *
 * - pro_plugin      Main file of the PRO plugin (folder/file.php). Without it, PRO templates show "Buy PRO".
 * - license_option  Site option with the license data, used only when the PRO plugin does not provide
 *                   bst_pro_license_status(): an array with "status" = active / expired / anything else.
 * - buy_url         "Buy PRO" link.
 * - renew_url       "Renew License" link.
 * - activate_url    "Activate License" link (the License page of the PRO plugin in the Blocks Starter Templates menu).
 *
 * @package BlocksStarterTemplates
 */

defined( 'ABSPATH' ) || exit;

return array(
	'pro_plugin'     => 'starter-templates-pro/starter-templates-pro.php',
	// Also read by Starter Templates PRO 1.0 (before it had bst_pro_license_status()).
	'license_option' => 'fse_slt_license',
	'buy_url'        => 'https://wp-fse.com/starter-templates-pro/',
	'renew_url'      => 'https://wp-fse.com/my-account/',
	'activate_url'   => admin_url( 'admin.php?page=blocks-starter-templates-license' ),
);
