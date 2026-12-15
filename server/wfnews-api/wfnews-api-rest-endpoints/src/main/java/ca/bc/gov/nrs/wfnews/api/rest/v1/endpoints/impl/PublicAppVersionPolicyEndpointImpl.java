package ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl;

import jakarta.ws.rs.core.GenericEntity;
import jakarta.ws.rs.core.Response;

import org.springframework.beans.factory.annotation.Autowired;

import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.PublicAppVersionPolicyEndpoint;
import ca.bc.gov.nrs.wfnews.api.rest.v1.resource.AppVersionPolicyResource;
import ca.bc.gov.nrs.wfnews.service.api.v1.AppVersionPolicyService;

public class PublicAppVersionPolicyEndpointImpl extends WfNewsBaseEndpointsImpl
		implements PublicAppVersionPolicyEndpoint {
	@Autowired
	private AppVersionPolicyService appVersionPolicyService;

	public void setAppVersionPolicyService(AppVersionPolicyService appVersionPolicyService) {
		this.appVersionPolicyService = appVersionPolicyService;
	}

	@Override
	public Response getAppVersionPolicy() {
		Response response = null;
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
}
