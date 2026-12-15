package ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl;

import jakarta.ws.rs.core.GenericEntity;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.Response.Status;

import org.springframework.beans.factory.annotation.Autowired;

import ca.bc.gov.nrs.common.wfone.rest.resource.MessageListRsrc;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.AppVersionPolicyEndpoint;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.security.Scopes;
import ca.bc.gov.nrs.wfnews.api.rest.v1.resource.AppVersionPolicyResource;
import ca.bc.gov.nrs.wfnews.service.api.v1.AppVersionPolicyService;
import ca.bc.gov.nrs.wfone.common.service.api.ValidationFailureException;

public class AppVersionPolicyEndpointImpl extends WfNewsBaseEndpointsImpl implements AppVersionPolicyEndpoint {
	@Autowired
	private AppVersionPolicyService appVersionPolicyService;

	public void setAppVersionPolicyService(AppVersionPolicyService appVersionPolicyService) {
		this.appVersionPolicyService = appVersionPolicyService;
	}

	@Override
	public Response getAppVersionPolicy() {
		Response response = null;

		logRequest();

		if (!hasAuthority(Scopes.GET_TOPLEVEL)) {
			return Response.status(Status.FORBIDDEN).build();
		}

		try {
			AppVersionPolicyResource result = this.appVersionPolicyService.getAppVersionPolicy();
			GenericEntity<AppVersionPolicyResource> entity = new GenericEntity<AppVersionPolicyResource>(result) {
				/* do nothing */
			};
			response = Response.ok(entity).build();
		} catch (Throwable t) {
			response = getInternalServerErrorResponse(t);
		}

		logResponse(response);

		return response;
	}

	@Override
	public Response updateAppVersionPolicy(AppVersionPolicyResource resource) {
		Response response = null;

		logRequest();

		if (!hasAuthority(Scopes.UPDATE_PUBLISHED_INCIDENT)) {
			return Response.status(Status.FORBIDDEN).build();
		}

		try {
			AppVersionPolicyResource result = this.appVersionPolicyService.updateAppVersionPolicy(
					resource,
					getWebAdeAuthentication());
			GenericEntity<AppVersionPolicyResource> entity = new GenericEntity<AppVersionPolicyResource>(result) {
				/* do nothing */
			};
			response = Response.ok(entity).build();
		} catch (ValidationFailureException e) {
			response = Response.status(Status.BAD_REQUEST)
					.entity(new MessageListRsrc(e.getValidationErrors()))
					.build();
		} catch (Throwable t) {
			response = getInternalServerErrorResponse(t);
		}

		logResponse(response);

		return response;
	}
}
