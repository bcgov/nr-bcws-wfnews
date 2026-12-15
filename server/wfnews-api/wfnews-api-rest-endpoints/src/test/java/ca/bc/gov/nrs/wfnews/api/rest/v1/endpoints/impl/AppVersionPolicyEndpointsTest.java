package ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;

import jakarta.ws.rs.core.Response;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import ca.bc.gov.nrs.common.service.ServiceException;
import ca.bc.gov.nrs.common.wfone.rest.resource.MessageListRsrc;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.security.Scopes;
import ca.bc.gov.nrs.wfnews.api.rest.v1.resource.AppVersionPolicyResource;
import ca.bc.gov.nrs.wfnews.api.rest.v1.resource.PlatformVersionPolicyResource;
import ca.bc.gov.nrs.wfnews.service.api.v1.AppVersionPolicyService;
import ca.bc.gov.nrs.wfone.common.model.Message;
import ca.bc.gov.nrs.wfone.common.service.api.ValidationFailureException;
import ca.bc.gov.nrs.wfone.common.utils.MessageBuilder;
import ca.bc.gov.nrs.wfone.common.webade.authentication.WebAdeAuthentication;

public class AppVersionPolicyEndpointsTest {

	@AfterEach
	public void tearDown() {
		SecurityContextHolder.clearContext();
	}

	@Test
	public void publicEndpointReturns200WithPolicy() {
		StubService stubService = new StubService();
		PublicAppVersionPolicyEndpointImpl endpoint = new PublicAppVersionPolicyEndpointImpl() {
			@Override
			protected void logResponse(Response response) {
			}
		};
		endpoint.setAppVersionPolicyService(stubService);

		Response response = endpoint.getAppVersionPolicy();

		assertEquals(200, response.getStatus());
		AppVersionPolicyResource body = (AppVersionPolicyResource) response.getEntity();
		assertEquals(1099, body.getAndroid().getLatestBuild());
		assertEquals(413, body.getIos().getLatestBuild());
	}

	@Test
	public void adminGetRequiresTopLevelScope() {
		AppVersionPolicyEndpointImpl endpoint = newTestableAdminEndpoint(new StubService());

		setAuth("IDIR\\TEST", Scopes.UPDATE_PUBLISHED_INCIDENT);
		Response forbidden = endpoint.getAppVersionPolicy();
		assertEquals(403, forbidden.getStatus());

		setAuth("IDIR\\TEST", Scopes.GET_TOPLEVEL);
		Response ok = endpoint.getAppVersionPolicy();
		assertEquals(200, ok.getStatus());
		assertNotNull(ok.getEntity());
	}

	@Test
	public void adminPutEnforcesScopeValidationAndSuccess() {
		StubService stubService = new StubService();
		AppVersionPolicyEndpointImpl endpoint = newTestableAdminEndpoint(stubService);

		AppVersionPolicyResource payload = new AppVersionPolicyResource();
		payload.setAndroid(new PlatformVersionPolicyResource(1100, 1000));

		setAuth("IDIR\\TEST", Scopes.GET_TOPLEVEL);
		Response forbidden = endpoint.updateAppVersionPolicy(payload);
		assertEquals(403, forbidden.getStatus());

		setAuth("IDIR\\TEST", Scopes.GET_TOPLEVEL, Scopes.UPDATE_PUBLISHED_INCIDENT);
		stubService.validationFailure = true;
		Response badRequest = endpoint.updateAppVersionPolicy(payload);
		assertEquals(400, badRequest.getStatus());
		assertTrue(badRequest.getEntity() instanceof MessageListRsrc);

		stubService.validationFailure = false;
		Response ok = endpoint.updateAppVersionPolicy(payload);
		assertEquals(200, ok.getStatus());
		assertEquals("IDIR\\TEST", stubService.lastUserId);
	}

	private static AppVersionPolicyEndpointImpl newTestableAdminEndpoint(AppVersionPolicyService service) {
		AppVersionPolicyEndpointImpl endpoint = new AppVersionPolicyEndpointImpl() {
			@Override
			protected void logRequest() {
			}

			@Override
			protected void logResponse(Response response) {
			}
		};
		endpoint.setAppVersionPolicyService(service);
		return endpoint;
	}

	private static void setAuth(String userId, String... scopes) {
		List<GrantedAuthority> authorities = new ArrayList<>();
		for (String scope : scopes) {
			authorities.add(new SimpleGrantedAuthority(scope));
		}
		Collection<GrantedAuthority> unmodifiable = Collections.unmodifiableList(authorities);

		WebAdeAuthentication auth = (WebAdeAuthentication) Proxy.newProxyInstance(
				WebAdeAuthentication.class.getClassLoader(),
				new Class<?>[] { WebAdeAuthentication.class },
				(proxy, method, args) -> {
					switch (method.getName()) {
					case "getUserId":
						return userId;
					case "getAuthorities":
						return unmodifiable;
					case "isAuthenticated":
						return true;
					case "toString":
						return "StubAuth(" + userId + ")";
					default:
						return null;
					}
				});

		SecurityContextHolder.getContext().setAuthentication(auth);
	}

	private static final class StubService implements AppVersionPolicyService {
		private boolean validationFailure;
		private String lastUserId;

		@Override
		public AppVersionPolicyResource getAppVersionPolicy() throws ServiceException {
			AppVersionPolicyResource res = new AppVersionPolicyResource();
			res.setAndroid(new PlatformVersionPolicyResource(1099, 0));
			res.setIos(new PlatformVersionPolicyResource(413, 0));
			return res;
		}

		@Override
		public AppVersionPolicyResource updateAppVersionPolicy(
				AppVersionPolicyResource policy,
				WebAdeAuthentication webAdeAuthentication) throws ValidationFailureException, ServiceException {
			if (this.validationFailure) {
				List<Message> errors = Collections.singletonList(
						new MessageBuilder("android.latestBuild", "invalid", "Invalid build").getMessage());
				throw new ValidationFailureException(errors);
			}
			this.lastUserId = webAdeAuthentication != null ? webAdeAuthentication.getUserId() : null;
			return policy;
		}
	}
}
