terraform {
  required_providers {
    cloudflare = {
      source = "cloudflare/cloudflare"
    }
  }
}

# Reads the token from the CLOUDFLARE_API_TOKEN environment variable.
provider "cloudflare" {}

# Set with TF_VAR_account_id in ~/.zshrc
variable "account_id" {
    type = string
}

locals {
  domain     = "open-exposure.com"
}

# The domain you bought (Cloudflare made this "zone" for it).
data "cloudflare_zone" "site" {
  filter = { name = local.domain }
}

# Map tiles: tiles.open-exposure.com/<layer>.pmtiles
resource "cloudflare_r2_bucket" "tiles" {
  account_id = var.account_id
  name       = "open-exposure-tiles"
}

resource "cloudflare_r2_custom_domain" "tiles" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.tiles.name
  domain      = "tiles.${local.domain}"
  zone_id     = data.cloudflare_zone.site.zone_id
  enabled     = true
}

# Let the site (a different address) read the tiles in pieces (range requests).
resource "cloudflare_r2_bucket_cors" "tiles" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.tiles.name
  rules = [{
    allowed = {
      methods = ["GET", "HEAD"]
      origins = ["https://${local.domain}"]
      headers = ["range", "if-match"]
    }
    expose_headers  = ["etag"]
    max_age_seconds = 3600
  }]
}

# The site itself: open-exposure.com
resource "cloudflare_pages_project" "site" {
  account_id        = var.account_id
  name              = "open-exposure"
  production_branch = "main"
}

resource "cloudflare_pages_domain" "site" {
  account_id   = var.account_id
  project_name = cloudflare_pages_project.site.name
  name         = local.domain
}

resource "cloudflare_dns_record" "site" {
  zone_id = data.cloudflare_zone.site.zone_id
  name    = local.domain
  type    = "CNAME"
  content = cloudflare_pages_project.site.subdomain # open-exposure.pages.dev
  proxied = true
  ttl     = 1 # 1 = automatic
}