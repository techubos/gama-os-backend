#!/usr/bin/env python3
"""E2E Browser Test - Real Login Flow"""
from playwright.sync_api import sync_playwright

BACKEND_URL = "http://localhost:3001"
FRONTEND_URL = "http://localhost:3000"

def test_login_real():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context()
        page = context.new_page()

        print("=== E2E Browser Test: Login Real ===\n")

        # 1. Go to frontend
        print(f"1. Navigating to {FRONTEND_URL}...")
        page.goto(FRONTEND_URL)
        page.wait_for_load_state('networkidle')
        page.wait_for_timeout(2000)

        # Take screenshot of initial state
        page.screenshot(path='/tmp/e2e_01_initial.png', full_page=True)
        print(f"   Screenshot saved: /tmp/e2e_01_initial.png")

        # 2. Check what we see
        content = page.content()
        print(f"   Page title: {page.title()}")
        print(f"   Page URL: {page.url}")

        # Check for login form
        login_form = page.locator('form').first
        if login_form.count() > 0:
            print("   ✓ Login form found")
        else:
            print("   ! No login form found, checking page content...")
            # Print any visible text
            body_text = page.locator('body').inner_text()
            print(f"   Body text (first 500 chars): {body_text[:500]}")

        # 3. Check console errors
        console_errors = []
        page.on('console', lambda msg: console_errors.append(f"[{msg.type}] {msg.text}") if msg.type == 'error' else None)

        # 4. Try to find login fields
        email_input = page.locator('input[type="email"], input[name="email"], input[name="username"]').first
        password_input = page.locator('input[type="password"]').first

        if email_input.count() > 0 and password_input.count() > 0:
            print("\n2. Found login fields, attempting login...")

            # Use test credentials
            test_email = "admin@gamaos.com"
            test_password = "admin123"

            email_input.fill(test_email)
            password_input.fill(test_password)

            # Find and click submit button
            submit_btn = page.locator('button[type="submit"], button:has-text("Entrar"), button:has-text("Login"), button:has-text("Acessar")').first
            if submit_btn.count() > 0:
                print(f"   Clicking: {submit_btn.inner_text()}")
                submit_btn.click()
                page.wait_for_timeout(3000)

                # Check result
                page.screenshot(path='/tmp/e2e_02_after_login.png', full_page=True)
                print(f"   Screenshot saved: /tmp/e2e_02_after_login.png")

                current_url = page.url
                print(f"   Current URL after login: {current_url}")

                if 'login' in current_url.lower():
                    print("   ! Still on login page - login may have failed")
                    error_msg = page.locator('.error, .alert-error, [class*="error"]').first.inner_text()
                    print(f"   Error message: {error_msg}")
                else:
                    print("   ✓ Login successful!")
            else:
                print("   ! No submit button found")
        else:
            print("\n   ! Could not find login fields")
            print("   Looking for other input types...")
            all_inputs = page.locator('input').all()
            for inp in all_inputs[:5]:
                print(f"      - {inp.get_attribute('type')} | {inp.get_attribute('name')} | placeholder: {inp.get_attribute('placeholder')}")

        # 5. Print console errors
        if console_errors:
            print(f"\n3. Console Errors ({len(console_errors)}):")
            for err in console_errors[:5]:
                print(f"   - {err}")
        else:
            print("\n3. No console errors detected")

        browser.close()
        print("\n=== Test Complete ===")

if __name__ == "__main__":
    test_login_real()
